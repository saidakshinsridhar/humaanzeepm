-- Cross-workspace RLS isolation test (PostgreSQL 16)
-- Execute in a rolled-back transaction against a local or test DB with 0001_mvp_schema.sql applied.

BEGIN;

-- Create two isolated users and two isolated workspaces
DO $$
DECLARE
  v_user_a uuid := '11111111-1111-4111-8111-111111111111';
  v_user_b uuid := '22222222-2222-4222-8222-222222222222';
  v_ws_a uuid;
  v_ws_b uuid;
  v_proj_a uuid;
  v_state_a uuid;
  v_issue_a issues;
  v_visible_count int;
BEGIN
  INSERT INTO workspaces (name, slug) VALUES ('Workspace A', 'ws-a') RETURNING id INTO v_ws_a;
  INSERT INTO workspaces (name, slug) VALUES ('Workspace B', 'ws-b') RETURNING id INTO v_ws_b;

  INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (v_ws_a, v_user_a, 'owner');
  INSERT INTO workspace_members (workspace_id, user_id, role) VALUES (v_ws_b, v_user_b, 'owner');

  INSERT INTO projects (workspace_id, key, name) VALUES (v_ws_a, 'DOTS', 'Dots') RETURNING id INTO v_proj_a;
  INSERT INTO states (project_id, name, category, position) VALUES (v_proj_a, 'Todo', 'unstarted', 'a0') RETURNING id INTO v_state_a;

  -- Act as User A (Supabase JWT claims)
  PERFORM set_config('request.jwt.claim.sub', v_user_a::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_a::text, 'role', 'authenticated')::text, true);

  SELECT * INTO v_issue_a FROM create_issue_atomic(
    v_proj_a,
    'Secret Workspace A Issue',
    v_state_a,
    'a0',
    v_user_a
  );

  IF v_issue_a.seq_id <> 1 OR v_issue_a.version <> 1 THEN
    RAISE EXCEPTION 'Expected seq_id=1 and version=1, got seq_id=%, version=%', v_issue_a.seq_id, v_issue_a.version;
  END IF;

  -- Switch to User B (authenticated role) and verify User B sees 0 rows in Workspace A
  PERFORM set_config('request.jwt.claim.sub', v_user_b::text, true);
  PERFORM set_config('request.jwt.claims', json_build_object('sub', v_user_b::text, 'role', 'authenticated')::text, true);
  SET LOCAL ROLE authenticated;

  SELECT count(*) INTO v_visible_count FROM issues WHERE id = v_issue_a.id;
  IF v_visible_count <> 0 THEN
    RAISE EXCEPTION 'RLS VIOLATION: User B saw % issue(s) from Workspace A', v_visible_count;
  END IF;

  UPDATE issues SET title = 'Tampered' WHERE id = v_issue_a.id;
  IF FOUND THEN
    RAISE EXCEPTION 'RLS VIOLATION: User B updated issue in Workspace A';
  END IF;

  RESET ROLE;
END $$;

ROLLBACK;
