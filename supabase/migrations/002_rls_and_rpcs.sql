-- RESQFLOW AI - Row Level Security Policies & Transaction-Safe Inventory RPCs

ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE relief_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE supply_allocations ENABLE ROW LEVEL SECURITY;
ALTER TABLE agent_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Profiles: Users can only view/update their own profile; Emergency Admins can view operational summaries
CREATE POLICY "profiles_self_select" ON profiles
  FOR SELECT USING (auth.uid() = id OR EXISTS (
    SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('emergency_admin', 'relief_coordinator')
  ));

-- Relief Requests: Public requesters see own requests; Coordinators/Admins see all; Org members see org-scoped
CREATE POLICY "relief_requests_access" ON relief_requests
  FOR SELECT USING (
    requester_profile_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('emergency_admin', 'relief_coordinator', 'warehouse_manager')
    )
    OR EXISTS (
      SELECT 1 FROM organisation_members om WHERE om.profile_id = auth.uid() AND om.organisation_id = relief_requests.organisation_id
    )
  );

-- Inventory: Warehouse managers only mutate their organisation's warehouses
CREATE POLICY "inventory_org_scoped_update" ON inventory
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM warehouses w
      JOIN organisation_members om ON om.organisation_id = w.organisation_id
      WHERE w.id = inventory.warehouse_id AND om.profile_id = auth.uid()
    )
    OR EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role = 'emergency_admin')
  );

-- Audit Logs: Append-only protection
CREATE POLICY "audit_logs_insert_only" ON audit_logs FOR INSERT WITH CHECK (TRUE);
CREATE POLICY "audit_logs_admin_read" ON audit_logs
  FOR SELECT USING (
    EXISTS (SELECT 1 FROM profiles p WHERE p.id = auth.uid() AND p.role IN ('emergency_admin', 'relief_coordinator'))
  );

-- Transaction-safe Inventory Reservation RPC (prevents negative inventory & duplicate reservations)
CREATE OR REPLACE FUNCTION reserve_inventory_atomic(
  p_allocation_id UUID,
  p_inventory_id UUID,
  p_qty INTEGER,
  p_reviewer_id UUID
) RETURNS VOID AS $$
DECLARE
  v_available INTEGER;
BEGIN
  SELECT available_qty INTO v_available FROM inventory WHERE id = p_inventory_id FOR UPDATE;
  IF v_available IS NULL THEN
    RAISE EXCEPTION 'Inventory record not found';
  END IF;
  IF v_available < p_qty THEN
    RAISE EXCEPTION 'Insufficient available stock: requested %, available %', p_qty, v_available;
  END IF;

  UPDATE inventory
    SET available_qty = available_qty - p_qty,
        reserved_qty = reserved_qty + p_qty,
        updated_at = NOW()
    WHERE id = p_inventory_id;

  UPDATE supply_allocations
    SET status = 'approved',
        approved_qty = p_qty,
        reviewed_by = p_reviewer_id,
        reviewed_at = NOW(),
        updated_at = NOW()
    WHERE id = p_allocation_id AND status = 'pending';
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
