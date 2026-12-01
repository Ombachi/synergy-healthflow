-- Litu Vault · Dec 2026: admission branch scope, Facility Admin bed/ward/store access,
-- and automatic billing of dispensed chronic refills.
-- Safe to run more than once. Run the whole file in one go in the external database's SQL editor.

-- 0. Helpers this file relies on (recreated with the same behaviour as Lovable Cloud).
CREATE OR REPLACE FUNCTION public.is_platform_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid() AND role::text = 'superadmin')
$$;

CREATE OR REPLACE FUNCTION public.facility_has_role(_facility uuid, _roles text[]) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_platform_admin() OR EXISTS (
    SELECT 1 FROM public.user_facilities uf
    WHERE uf.user_id = auth.uid() AND uf.facility_id = _facility
      AND (uf.role::text = ANY(_roles) OR (uf.role IS NULL AND EXISTS (
        SELECT 1 FROM public.user_roles ur WHERE ur.user_id = auth.uid()
          AND ur.role::text = ANY(_roles) AND ur.role::text NOT IN ('superadmin','facility_admin')))))
$$;

CREATE OR REPLACE FUNCTION public.is_any_facility_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_platform_admin() OR EXISTS (
    SELECT 1 FROM public.user_facilities uf WHERE uf.user_id = auth.uid() AND uf.role::text = 'facility_admin')
$$;
GRANT EXECUTE ON FUNCTION public.is_platform_admin(), public.facility_has_role(uuid, text[]), public.is_any_facility_admin() TO authenticated;

-- 1. Admissions carry their branch and the patient's open visit.
ALTER TABLE public.admissions ADD COLUMN IF NOT EXISTS facility_id uuid;
ALTER TABLE public.admissions ADD COLUMN IF NOT EXISTS visit_id uuid;
CREATE INDEX IF NOT EXISTS admissions_facility_active_idx ON public.admissions (facility_id, discharged_at);

UPDATE public.admissions a SET visit_id = v.id
FROM LATERAL (SELECT id FROM public.visits WHERE patient_id = a.patient_id ORDER BY created_at DESC LIMIT 1) v
WHERE a.visit_id IS NULL;
UPDATE public.admissions a SET facility_id = v.facility_id
FROM public.visits v WHERE a.facility_id IS NULL AND a.visit_id = v.id AND v.facility_id IS NOT NULL;
UPDATE public.admissions a SET facility_id = p.facility_id
FROM public.patients p WHERE a.facility_id IS NULL AND a.patient_id = p.id AND p.facility_id IS NOT NULL;
UPDATE public.admissions SET status = 'active'
WHERE discharged_at IS NULL AND (status IS NULL OR status NOT IN ('active','admitted','discharged','cancelled'));

CREATE OR REPLACE FUNCTION public.admissions_fill_scope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.visit_id IS NULL THEN
    SELECT v.id INTO NEW.visit_id FROM public.visits v
    WHERE v.patient_id = NEW.patient_id AND v.status = 'open' ORDER BY v.created_at DESC LIMIT 1;
  END IF;
  IF NEW.facility_id IS NULL AND NEW.visit_id IS NOT NULL THEN
    SELECT v.facility_id INTO NEW.facility_id FROM public.visits v WHERE v.id = NEW.visit_id;
  END IF;
  IF NEW.facility_id IS NULL THEN
    SELECT p.facility_id INTO NEW.facility_id FROM public.patients p WHERE p.id = NEW.patient_id;
  END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_admissions_fill_scope ON public.admissions;
CREATE TRIGGER trg_admissions_fill_scope BEFORE INSERT ON public.admissions
FOR EACH ROW EXECUTE FUNCTION public.admissions_fill_scope();

-- 2. Access: clinical staff keep their access; Facility Admin manages its branch's stays, beds, wards and store.
ALTER TABLE public.admissions ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "adm facility admin manage" ON public.admissions;
CREATE POLICY "adm facility admin manage" ON public.admissions FOR ALL TO authenticated
USING (public.facility_has_role(facility_id, ARRAY['facility_admin']))
WITH CHECK (public.facility_has_role(facility_id, ARRAY['facility_admin']));

DROP POLICY IF EXISTS "beds facility admin manage" ON public.beds;
CREATE POLICY "beds facility admin manage" ON public.beds FOR ALL TO authenticated
USING (public.is_any_facility_admin()) WITH CHECK (public.is_any_facility_admin());
DROP POLICY IF EXISTS "wards facility admin manage" ON public.wards;
CREATE POLICY "wards facility admin manage" ON public.wards FOR ALL TO authenticated
USING (public.is_any_facility_admin()) WITH CHECK (public.is_any_facility_admin());

ALTER TABLE public.inventory_items ADD COLUMN IF NOT EXISTS unit_price_cents integer NOT NULL DEFAULT 0;
DROP POLICY IF EXISTS "inventory branch managers write" ON public.inventory_items;
CREATE POLICY "inventory branch managers write" ON public.inventory_items FOR ALL TO authenticated
USING (public.facility_has_role(facility_id, ARRAY['facility_admin','store_keeper']))
WITH CHECK (public.facility_has_role(facility_id, ARRAY['facility_admin','store_keeper']));

DROP POLICY IF EXISTS "mov branch managers" ON public.inventory_movements;
CREATE POLICY "mov branch managers" ON public.inventory_movements FOR ALL TO authenticated
USING (EXISTS (SELECT 1 FROM public.inventory_items i WHERE i.id = inventory_item_id
  AND public.facility_has_role(i.facility_id, ARRAY['facility_admin','store_keeper'])))
WITH CHECK (EXISTS (SELECT 1 FROM public.inventory_items i WHERE i.id = inventory_item_id
  AND public.facility_has_role(i.facility_id, ARRAY['facility_admin','store_keeper'])));

-- 3. Doctors can push procedures into the nursing queue.
DROP POLICY IF EXISTS "q insert clinical" ON public.visit_queue;
CREATE POLICY "q insert clinical" ON public.visit_queue FOR INSERT TO authenticated
WITH CHECK (EXISTS (SELECT 1 FROM public.user_roles WHERE user_id = auth.uid()
  AND role::text IN ('admin','doctor','nurse','receptionist','facility_admin')));

-- 4. Chronic refill billing: one bill line per dispensed refill.
CREATE OR REPLACE FUNCTION public.ensure_open_invoice(_visit uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_inv uuid; v_pat uuid;
BEGIN
  SELECT id INTO v_inv FROM invoices WHERE visit_id = _visit AND status IN ('draft','issued','partially_paid') LIMIT 1;
  IF v_inv IS NOT NULL THEN RETURN v_inv; END IF;
  SELECT patient_id INTO v_pat FROM visits WHERE id = _visit;
  INSERT INTO invoices (visit_id, patient_id, status) VALUES (_visit, v_pat, 'draft') RETURNING id INTO v_inv;
  RETURN v_inv;
END $$;

CREATE OR REPLACE FUNCTION public.bill_chronic_refill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE v_qty int; v_unit int := 0; v_visit uuid; v_inv uuid;
BEGIN
  IF NEW.status <> 'dispensed' OR OLD.status = 'dispensed' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM invoice_items WHERE ref_table = 'refill_requests' AND ref_id = NEW.id) THEN RETURN NEW; END IF;

  v_qty := GREATEST(COALESCE(NEW.dispensed_quantity, NEW.quantity, 1)::int, 1);
  IF NEW.inventory_item_id IS NOT NULL THEN
    SELECT COALESCE(unit_price_cents, 0) INTO v_unit FROM inventory_items WHERE id = NEW.inventory_item_id;
  END IF;
  IF COALESCE(v_unit, 0) = 0 AND EXISTS (SELECT 1 FROM information_schema.columns
      WHERE table_schema = 'public' AND table_name = 'drug_catalog' AND column_name = 'unit_price_cents') THEN
    EXECUTE 'SELECT unit_price_cents FROM drug_catalog WHERE drug_name ILIKE $1 AND unit_price_cents > 0 LIMIT 1'
      INTO v_unit USING NEW.medication;
  END IF;
  IF COALESCE(v_unit, 0) = 0 THEN
    SELECT unit_price_cents INTO v_unit FROM service_catalog
    WHERE active AND name ILIKE NEW.medication AND unit_price_cents > 0 LIMIT 1;
  END IF;
  v_unit := COALESCE(v_unit, 0);

  SELECT id INTO v_visit FROM visits
  WHERE patient_id = NEW.patient_id AND status = 'open'
  ORDER BY (id = NEW.encounter_id) DESC NULLS LAST, created_at DESC LIMIT 1;

  IF v_visit IS NOT NULL THEN
    v_inv := ensure_open_invoice(v_visit);
  ELSE
    SELECT id INTO v_inv FROM invoices
    WHERE patient_id = NEW.patient_id AND visit_id IS NULL AND status IN ('draft','issued','partially_paid')
    ORDER BY created_at DESC LIMIT 1;
    IF v_inv IS NULL THEN
      INSERT INTO invoices (patient_id, visit_id, status, notes, created_by)
      VALUES (NEW.patient_id, NULL, 'draft', 'Chronic care refills', NEW.dispensed_by)
      RETURNING id INTO v_inv;
    END IF;
  END IF;

  INSERT INTO invoice_items (invoice_id, kind, ref_table, ref_id, description, qty, unit_price_cents, amount_cents)
  VALUES (v_inv, 'pharmacy', 'refill_requests', NEW.id,
          'Chronic refill: ' || NEW.medication || COALESCE(' ' || NEW.dose, ''), v_qty, v_unit, v_qty * v_unit);
  UPDATE invoices SET total_cents = total_cents + (v_qty * v_unit) WHERE id = v_inv;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS trg_bill_chronic_refill ON public.refill_requests;
CREATE TRIGGER trg_bill_chronic_refill AFTER UPDATE OF status ON public.refill_requests
FOR EACH ROW EXECUTE FUNCTION public.bill_chronic_refill();

NOTIFY pgrst, 'reload schema';

-- Check afterwards: every open stay should show a branch.
-- SELECT a.id, p.full_name, a.status, a.facility_id, a.visit_id FROM public.admissions a
-- JOIN public.patients p ON p.id = a.patient_id WHERE a.discharged_at IS NULL;
