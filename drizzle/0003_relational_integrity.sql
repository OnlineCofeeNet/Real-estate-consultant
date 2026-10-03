-- 0003: relational integrity + tenant-aware indexes
-- Safe rollout: foreign keys are NOT VALID so existing orphaned data does not block deployment.
-- New writes are validated immediately. Run the validation statements after data cleanup.

CREATE INDEX IF NOT EXISTS customers_agency_idx ON customers (agency_id);
CREATE INDEX IF NOT EXISTS invoices_agency_contract_idx ON invoices (agency_id, contract_id);
CREATE INDEX IF NOT EXISTS invoices_agency_number_idx ON invoices (agency_id, invoice_number);
CREATE INDEX IF NOT EXISTS payments_agency_invoice_idx ON payments (agency_id, invoice_id);
CREATE INDEX IF NOT EXISTS payments_agency_contract_idx ON payments (agency_id, contract_id);
CREATE INDEX IF NOT EXISTS properties_agency_code_idx ON properties (agency_id, code);
CREATE INDEX IF NOT EXISTS properties_agency_status_idx ON properties (agency_id, status);
CREATE INDEX IF NOT EXISTS property_requests_agency_customer_idx ON property_requests (agency_id, customer_id);
CREATE INDEX IF NOT EXISTS property_shares_agency_property_idx ON property_shares (agency_id, property_id);

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'invoices_contract_id_fk') THEN
    ALTER TABLE invoices ADD CONSTRAINT invoices_contract_id_fk
      FOREIGN KEY (contract_id) REFERENCES contracts(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payments_invoice_id_fk') THEN
    ALTER TABLE payments ADD CONSTRAINT payments_invoice_id_fk
      FOREIGN KEY (invoice_id) REFERENCES invoices(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payments_contract_id_fk') THEN
    ALTER TABLE payments ADD CONSTRAINT payments_contract_id_fk
      FOREIGN KEY (contract_id) REFERENCES contracts(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'property_requests_customer_id_fk') THEN
    ALTER TABLE property_requests ADD CONSTRAINT property_requests_customer_id_fk
      FOREIGN KEY (customer_id) REFERENCES customers(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'property_shares_property_id_fk') THEN
    ALTER TABLE property_shares ADD CONSTRAINT property_shares_property_id_fk
      FOREIGN KEY (property_id) REFERENCES properties(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'property_shares_customer_id_fk') THEN
    ALTER TABLE property_shares ADD CONSTRAINT property_shares_customer_id_fk
      FOREIGN KEY (customer_id) REFERENCES customers(id) NOT VALID;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'property_shares_request_id_fk') THEN
    ALTER TABLE property_shares ADD CONSTRAINT property_shares_request_id_fk
      FOREIGN KEY (request_id) REFERENCES property_requests(id) NOT VALID;
  END IF;
END $$;

-- After orphan cleanup, validate with:
-- ALTER TABLE invoices VALIDATE CONSTRAINT invoices_contract_id_fk;
-- ALTER TABLE payments VALIDATE CONSTRAINT payments_invoice_id_fk;
-- ALTER TABLE payments VALIDATE CONSTRAINT payments_contract_id_fk;
-- ALTER TABLE property_requests VALIDATE CONSTRAINT property_requests_customer_id_fk;
-- ALTER TABLE property_shares VALIDATE CONSTRAINT property_shares_property_id_fk;
-- ALTER TABLE property_shares VALIDATE CONSTRAINT property_shares_customer_id_fk;
-- ALTER TABLE property_shares VALIDATE CONSTRAINT property_shares_request_id_fk;
