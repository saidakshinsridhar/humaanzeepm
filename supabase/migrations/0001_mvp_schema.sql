-- Humanzee PM MVP Schema (PostgreSQL 16 + Supabase Free)
-- 6 tables, indexes, optimistic version trigger, atomic issue creation, and fast (select auth.uid()) RLS.

CREATE EXTENSION IF NOT EXISTS pgcrypto;

CREATE TABLE workspaces (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  slug text UNIQUE NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE workspace_members (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  user_id uuid NOT NULL,
  role text NOT NULL CHECK (role IN ('owner', 'admin', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, user_id)
);

CREATE TABLE projects (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  key text NOT NULL CHECK (key ~ '^[A-Z0-9]{2,8}$'),
  name text NOT NULL,
  issue_seq int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (workspace_id, key)
);

CREATE TABLE states (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name text NOT NULL,
  category text NOT NULL CHECK (category IN ('backlog', 'unstarted', 'started', 'completed', 'cancelled')),
  color text NOT NULL DEFAULT '#64748b',
  position text NOT NULL
);

CREATE TABLE issues (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  project_id uuid NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  seq_id int NOT NULL,
  title text NOT NULL,
  description_md text NOT NULL DEFAULT '',
  state_id uuid NOT NULL REFERENCES states(id),
  priority text NOT NULL DEFAULT 'none' CHECK (priority IN ('urgent', 'high', 'medium', 'low', 'none')),
  assignee_id uuid,
  position text NOT NULL,
  due_date date,
  labels text[] NOT NULL DEFAULT '{}',
  git_branch text,
  pr_url text,
  version int NOT NULL DEFAULT 1,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (project_id, seq_id)
);

CREATE TABLE issue_comments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  issue_id uuid NOT NULL REFERENCES issues(id) ON DELETE CASCADE,
  author_id uuid NOT NULL,
  body_md text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Indexes
CREATE INDEX idx_issues_board ON issues (project_id, state_id, position);
CREATE INDEX idx_issues_sync ON issues (project_id, updated_at);
CREATE INDEX idx_issues_assignee ON issues (assignee_id) WHERE assignee_id IS NOT NULL;
CREATE INDEX idx_comments_issue ON issue_comments (issue_id, created_at ASC);

-- Optimistic locking version bump & updated_at trigger
CREATE OR REPLACE FUNCTION bump_issue_meta() RETURNS trigger AS $$
BEGIN
  NEW.updated_at := now();
  NEW.version := OLD.version + 1;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_issues_bump
  BEFORE UPDATE ON issues
  FOR EACH ROW EXECUTE FUNCTION bump_issue_meta();

-- Atomic issue creation (prevents seq_id race conditions)
CREATE OR REPLACE FUNCTION create_issue_atomic(
  p_project_id uuid,
  p_title text,
  p_state_id uuid,
  p_position text,
  p_created_by uuid,
  p_description_md text DEFAULT '',
  p_priority text DEFAULT 'none',
  p_assignee_id uuid DEFAULT NULL
) RETURNS issues AS $$
DECLARE
  v_ws_id uuid;
  v_seq int;
  v_row issues;
BEGIN
  UPDATE projects
     SET issue_seq = issue_seq + 1
   WHERE id = p_project_id
   RETURNING workspace_id, issue_seq INTO v_ws_id, v_seq;

  IF NOT FOUND THEN RAISE EXCEPTION 'Project not found'; END IF;

  INSERT INTO issues (
    project_id, workspace_id, seq_id, title, description_md,
    state_id, priority, assignee_id, position, created_by
  ) VALUES (
    p_project_id, v_ws_id, v_seq, p_title, p_description_md,
    p_state_id, p_priority, p_assignee_id, p_position, p_created_by
  ) RETURNING * INTO v_row;

  RETURN v_row;
END;
$$ LANGUAGE plpgsql SECURITY INVOKER;

-- ============================================================================
-- Row-Level Security (RLS)
-- All auth.uid() calls are wrapped in (select auth.uid()) per PostgreSQL/Supabase
-- performance best practices.
-- ============================================================================

ALTER TABLE workspaces ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE projects ENABLE ROW LEVEL SECURITY;
ALTER TABLE states ENABLE ROW LEVEL SECURITY;
ALTER TABLE issues ENABLE ROW LEVEL SECURITY;
ALTER TABLE issue_comments ENABLE ROW LEVEL SECURITY;

-- Helper predicates (STABLE, SECURITY DEFINER to avoid recursive RLS on workspace_members)
CREATE OR REPLACE FUNCTION is_workspace_member(p_workspace_id uuid)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM workspace_members wm
     WHERE wm.workspace_id = p_workspace_id
       AND wm.user_id = (select auth.uid())
  );
$$;

CREATE OR REPLACE FUNCTION has_workspace_role(p_workspace_id uuid, p_roles text[])
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
      FROM workspace_members wm
     WHERE wm.workspace_id = p_workspace_id
       AND wm.user_id = (select auth.uid())
       AND wm.role = ANY(p_roles)
  );
$$;

-- workspaces
CREATE POLICY workspaces_select_member ON workspaces
  FOR SELECT USING (is_workspace_member(id));

CREATE POLICY workspaces_insert_authenticated ON workspaces
  FOR INSERT WITH CHECK ((select auth.uid()) IS NOT NULL);

CREATE POLICY workspaces_update_admin ON workspaces
  FOR UPDATE USING (has_workspace_role(id, ARRAY['owner', 'admin']));

-- workspace_members
CREATE POLICY workspace_members_select_member ON workspace_members
  FOR SELECT USING (is_workspace_member(workspace_id));

CREATE POLICY workspace_members_insert_owner_or_admin ON workspace_members
  FOR INSERT WITH CHECK (
    has_workspace_role(workspace_id, ARRAY['owner', 'admin'])
    OR (
      user_id = (select auth.uid())
      AND role = 'owner'
      AND NOT EXISTS (
        SELECT 1 FROM workspace_members wm2 WHERE wm2.workspace_id = workspace_id
      )
    )
  );

CREATE POLICY workspace_members_delete_owner_or_admin ON workspace_members
  FOR DELETE USING (has_workspace_role(workspace_id, ARRAY['owner', 'admin']));

-- projects
CREATE POLICY projects_select_member ON projects
  FOR SELECT USING (is_workspace_member(workspace_id));

CREATE POLICY projects_insert_admin ON projects
  FOR INSERT WITH CHECK (has_workspace_role(workspace_id, ARRAY['owner', 'admin']));

-- Members need UPDATE on projects so SECURITY INVOKER create_issue_atomic() can increment issue_seq
CREATE POLICY projects_update_member ON projects
  FOR UPDATE USING (is_workspace_member(workspace_id))
  WITH CHECK (is_workspace_member(workspace_id));

-- states
CREATE POLICY states_select_member ON states
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM projects p
       WHERE p.id = states.project_id
         AND is_workspace_member(p.workspace_id)
    )
  );

CREATE POLICY states_insert_admin ON states
  FOR INSERT WITH CHECK (
    EXISTS (
      SELECT 1 FROM projects p
       WHERE p.id = states.project_id
         AND has_workspace_role(p.workspace_id, ARRAY['owner', 'admin'])
    )
  );

-- issues
CREATE POLICY issues_select_member ON issues
  FOR SELECT USING (is_workspace_member(workspace_id));

CREATE POLICY issues_insert_member ON issues
  FOR INSERT WITH CHECK (
    is_workspace_member(workspace_id)
    AND created_by = (select auth.uid())
  );

CREATE POLICY issues_update_member ON issues
  FOR UPDATE USING (is_workspace_member(workspace_id))
  WITH CHECK (is_workspace_member(workspace_id));

CREATE POLICY issues_delete_admin ON issues
  FOR DELETE USING (has_workspace_role(workspace_id, ARRAY['owner', 'admin']));

-- issue_comments
CREATE POLICY comments_select_member ON issue_comments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM issues i
       WHERE i.id = issue_comments.issue_id
         AND is_workspace_member(i.workspace_id)
    )
  );

CREATE POLICY comments_insert_member ON issue_comments
  FOR INSERT WITH CHECK (
    author_id = (select auth.uid())
    AND EXISTS (
      SELECT 1 FROM issues i
       WHERE i.id = issue_comments.issue_id
         AND is_workspace_member(i.workspace_id)
    )
  );

-- Enable Supabase Realtime for issues table (1 channel per project: project:<id>)
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE issues;
  END IF;
END $$;
