-- Ward-round billing: replaces the earlier trigger, which called add_invoice_line with the wrong arguments
-- and made saving a ward round fail. The app now calls post_ward_round_charge after saving a consultant review.
BEGIN;

DROP TRIGGER IF EXISTS trg_bill_ward_round ON public.ward_rounds;
DROP FUNCTION IF EXISTS public.bill_ward_round() CASCADE;
DROP FUNCTION IF EXISTS public.post_ward_round_charge(uuid);

CREATE FUNCTION public.post_ward_round_charge(_round_id uuid)
RETURNS void
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_visit uuid;
  v_type text;
  v_price integer;
BEGIN
  IF auth.uid() IS NULL THEN
    RAISE EXCEPTION 'Sign in to post a ward round charge';
  END IF;

  SELECT a.visit_id, lower(coalesce(r.round_type, ''))
    INTO v_visit, v_type
  FROM public.ward_rounds r
  JOIN public.admissions a ON a.id = r.admission_id
  WHERE r.id = _round_id;

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ward round not found';
  END IF;
  -- Only consultant reviews are charged.
  IF v_type NOT IN ('', 'consultant', 'review') THEN
    RETURN;
  END IF;
  IF v_visit IS NULL THEN
    RAISE EXCEPTION 'This admission has no linked visit, so the review charge was not added to a bill';
  END IF;
  -- One charge per round, however many times this is called.
  PERFORM pg_advisory_xact_lock(hashtext(_round_id::text));
  IF EXISTS (SELECT 1 FROM public.invoice_items WHERE ref_table = 'ward_rounds' AND ref_id = _round_id) THEN
    RETURN;
  END IF;

  SELECT unit_price_cents INTO v_price
  FROM public.service_catalog
  WHERE code = 'WARD_ROUND_CON' AND active
  LIMIT 1;

  PERFORM public.add_invoice_line(
    v_visit, 'consultation', 'ward_rounds', _round_id,
    'Inpatient Consultant Ward Round / Review', 1,
    CASE WHEN v_price IS NOT NULL AND v_price > 0 THEN v_price ELSE 150000 END
  );
END $$;

REVOKE ALL ON FUNCTION public.post_ward_round_charge(uuid) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.post_ward_round_charge(uuid) TO authenticated;

COMMIT;

NOTIFY pgrst, 'reload schema';
