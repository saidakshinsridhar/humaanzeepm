-- Add optional display_name on workspace_allowed_emails and seed the 7 authorized Humanzee Labs team emails.
ALTER TABLE workspace_allowed_emails
  ADD COLUMN IF NOT EXISTS display_name text;

INSERT INTO workspace_allowed_emails (workspace_id, email, role, display_name)
SELECT
  w.id,
  v.email,
  v.role,
  v.display_name
FROM workspaces w
CROSS JOIN (
  VALUES
    ('ssaidakshin@gmail.com', 'owner', 'Sai Dakshin'),
    ('nivesh28122005@gmail.com', 'admin', 'Nivesh'),
    ('monisshmanoj@gmail.com', 'admin', 'Monissh'),
    ('umaiyavant0@gmail.com', 'admin', 'Umaiyavan'),
    ('sharanofficial2686@gmail.com', 'member', 'Sharan'),
    ('gouthamsudhir0007@gmail.com', 'member', 'Goutham'),
    ('sivasairamallen772@gmail.com', 'member', 'Siva Sairam')
) AS v(email, role, display_name)
WHERE w.slug = 'humanzee-labs'
ON CONFLICT (workspace_id, email)
DO UPDATE SET
  role = EXCLUDED.role,
  display_name = EXCLUDED.display_name;
