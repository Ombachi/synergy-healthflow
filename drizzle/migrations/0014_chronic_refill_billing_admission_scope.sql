ALTER TABLE public.admissions ADD COLUMN IF NOT EXISTS facility_id uuid;
CREATE INDEX IF NOT EXISTS admissions_facility_active_idx ON public.admissions (facility_id, discharged_at);

UPDATE public.admissions a SET facility_id = v.facility_id
FROM public.visits v WHERE a.facility_id IS NULL AND a.visit_id = v.id AND v.facility_id IS NOT NULL;
UPDATE public.admissions a SET facility_id = p.facility_id
FROM public.patients p WHERE a.facility_id IS NULL AND a.patient_id = p.id AND p.facility_id IS NOT NULL;

CREATE OR REPLACE FUNCTION public.admissions_fill_scope() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.visit_id IS NULL THEN
    SELECT v.id INTO NEW.visit_id FROM public.visits v
    WHERE v.patient_id = NEW.patient_id AND v.status = 'open'
    ORDER BY v.created_at DESC LIMIT 1;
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

DROP POLICY IF EXISTS "adm facility admin manage" ON public.admissions;
CREATE POLICY "adm facility admin manage" ON public.admissions FOR ALL TO authenticated
USING (public.facility_has_role(facility_id, ARRAY['facility_admin']))
WITH CHECK (public.facility_has_role(facility_id, ARRAY['facility_admin']));

CREATE OR REPLACE FUNCTION public.is_any_facility_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.is_platform_admin() OR EXISTS (
    SELECT 1 FROM public.user_facilities uf WHERE uf.user_id = auth.uid() AND uf.role::text = 'facility_admin')
$$;
REVOKE EXECUTE ON FUNCTION public.is_any_facility_admin() FROM public, anon;
GRANT EXECUTE ON FUNCTION public.is_any_facility_admin() TO authenticated, service_role;

DROP POLICY IF EXISTS "beds facility admin manage" ON public.beds;
CREATE POLICY "beds facility admin manage" ON public.beds FOR ALL TO authenticated
USING (public.is_any_facility_admin()) WITH CHECK (public.is_any_facility_admin());
DROP POLICY IF EXISTS "wards facility admin manage" ON public.wards;
CREATE POLICY "wards facility admin manage" ON public.wards FOR ALL TO authenticated
USING (public.is_any_facility_admin()) WITH CHECK (public.is_any_facility_admin());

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

CREATE OR REPLACE FUNCTION public.bill_chronic_refill() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  v_qty int; v_unit int := 0; v_visit uuid; v_inv uuid;
BEGIN
  IF NEW.status <> 'dispensed' OR OLD.status = 'dispensed' THEN RETURN NEW; END IF;
  IF EXISTS (SELECT 1 FROM invoice_items WHERE ref_table = 'refill_requests' AND ref_id = NEW.id) THEN RETURN NEW; END IF;

  v_qty := GREATEST(COALESCE(NEW.dispensed_quantity, NEW.quantity, 1), 1);
  IF NEW.inventory_item_id IS NOT NULL THEN
    SELECT COALESCE(unit_price_cents, 0) INTO v_unit FROM inventory_items WHERE id = NEW.inventory_item_id;
  END IF;
  IF COALESCE(v_unit, 0) = 0 THEN
    SELECT unit_price_cents INTO v_unit FROM drug_catalog
    WHERE drug_name ILIKE NEW.medication AND unit_price_cents > 0 LIMIT 1;
  END IF;
  IF COALESCE(v_unit, 0) = 0 THEN
    SELECT unit_price_cents INTO v_unit FROM service_catalog
    WHERE active AND name ILIKE NEW.medication AND unit_price_cents > 0 LIMIT 1;
  END IF;
  v_unit := COALESCE(v_unit, 0);

  SELECT id INTO v_visit FROM visits
  WHERE patient_id = NEW.patient_id AND status = 'open'
    AND (NEW.encounter_id IS NULL OR id = NEW.encounter_id OR true)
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