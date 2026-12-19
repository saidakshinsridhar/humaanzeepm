-- Email allowlist for workspace access & automatic member onboarding
CREATE TABLE IF NOT EXISTS workspace_allowed_emails (
  workspace_id uuid NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,
  email text NOT NULL,
  role text NOT NULL DEFAULT 'member' CHECK (role IN ('owner', 'admin', 'member')),
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (workspace_id, email)
);

ALTER TABLE workspace_allowed_emails ENABLE ROW LEVEL SECURITY;

CREATE POLICY allowed_emails_select_admin ON workspace_allowed_emails
  FOR SELECT USING (has_workspace_role(workspace_id, ARRAY['owner', 'admin']));

CREATE POLICY allowed_emails_insert_admin ON workspace_allowed_emails
  FOR INSERT WITH CHECK (has_workspace_role(workspace_id, ARRAY['owner', 'admin']));

CREATE POLICY allowed_emails_delete_admin ON workspace_allowed_emails
  FOR DELETE USING (has_workspace_role(workspace_id, ARRAY['owner', 'admin']));
