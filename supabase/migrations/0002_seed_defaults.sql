-- Seed helper for Humanzee Labs & Dots workspace + default projects (DOTS, HDEV, OPS, LGL)
-- Run manually or via seed script with an owner UUID.

CREATE OR REPLACE FUNCTION seed_humanzee_workspace(p_owner_id uuid)
RETURNS uuid
LANGUAGE plpgsql
AS $$
DECLARE
  v_ws_id uuid;
  v_proj_id uuid;
  v_key text;
  v_name text;
  v_pairs text[][] := ARRAY[
    ARRAY['DOTS', 'Dots Core App'],
    ARRAY['HDEV', 'Humanzee Platform'],
    ARRAY['OPS', 'Operations & Infra'],
    ARRAY['LGL', 'Legal & Compliance']
  ];
BEGIN
  INSERT INTO workspaces (name, slug)
  VALUES ('Humanzee Labs', 'humanzee-labs')
  ON CONFLICT (slug) DO UPDATE SET name = EXCLUDED.name
  RETURNING id INTO v_ws_id;

  INSERT INTO workspace_members (workspace_id, user_id, role)
  VALUES (v_ws_id, p_owner_id, 'owner')
  ON CONFLICT (workspace_id, user_id) DO NOTHING;

  FOR i IN 1..array_length(v_pairs, 1) LOOP
    v_key := v_pairs[i][1];
    v_name := v_pairs[i][2];

    INSERT INTO projects (workspace_id, key, name)
    VALUES (v_ws_id, v_key, v_name)
    ON CONFLICT (workspace_id, key) DO NOTHING
    RETURNING id INTO v_proj_id;

    IF v_proj_id IS NOT NULL THEN
      INSERT INTO states (project_id, name, category, color, position) VALUES
        (v_proj_id, 'Backlog', 'backlog', '#64748b', 'a0'),
        (v_proj_id, 'Todo', 'unstarted', '#3b82f6', 'a1'),
        (v_proj_id, 'In Progress', 'started', '#f59e0b', 'a2'),
        (v_proj_id, 'In Review', 'started', '#8b5cf6', 'a3'),
        (v_proj_id, 'Done', 'completed', '#10b981', 'a4');
    END IF;
  END LOOP;

  RETURN v_ws_id;
END;
$$;
