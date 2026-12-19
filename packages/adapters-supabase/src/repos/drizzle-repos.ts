import { and, asc, desc, eq, gt, sql } from 'drizzle-orm';
import type {
  AllowedEmail,
  AtomicCreateIssueParams,
  CommentRepo,
  CreateProjectInput,
  CreateWorkspaceInput,
  HealthPort,
  Issue,
  IssueComment,
  IssueRepo,
  Priority,
  Project,
  ProjectRepo,
  Role,
  State,
  StateCategory,
  UpdateIssueInput,
  Workspace,
  WorkspaceMember,
  WorkspaceRepo,
} from '@humanzee/core';
import type { DrizzleDb } from '../db/client.js';
import {
  issueComments,
  issues,
  projects,
  states,
  workspaceAllowedEmails,
  workspaceMembers,
  workspaces,
} from '../db/schema.js';

function mapIssueRow(
  row: typeof issues.$inferSelect,
  commentCount?: number
): Issue {
  return {
    id: row.id,
    project_id: row.project_id,
    workspace_id: row.workspace_id,
    seq_id: row.seq_id,
    title: row.title,
    description_md: row.description_md,
    state_id: row.state_id,
    priority: row.priority as Priority,
    assignee_id: row.assignee_id,
    position: row.position,
    due_date: row.due_date,
    labels: row.labels ?? [],
    git_branch: row.git_branch,
    pr_url: row.pr_url,
    version: row.version,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
    ...(commentCount !== undefined ? { comment_count: commentCount } : {}),
  };
}

export class DrizzleWorkspaceRepo implements WorkspaceRepo {
  constructor(private readonly db: DrizzleDb) {}

  async listForUser(userId: string): Promise<Workspace[]> {
    const rows = await this.db
      .select({ workspace: workspaces })
      .from(workspaces)
      .innerJoin(
        workspaceMembers,
        eq(workspaceMembers.workspace_id, workspaces.id)
      )
      .where(eq(workspaceMembers.user_id, userId))
      .orderBy(asc(workspaces.created_at));
    return rows.map((r) => r.workspace);
  }

  async getById(workspaceId: string): Promise<Workspace | null> {
    const [row] = await this.db
      .select()
      .from(workspaces)
      .where(eq(workspaces.id, workspaceId))
      .limit(1);
    return row ?? null;
  }

  async getMemberRole(workspaceId: string, userId: string): Promise<Role | null> {
    const [row] = await this.db
      .select({ role: workspaceMembers.role })
      .from(workspaceMembers)
      .where(
        and(
          eq(workspaceMembers.workspace_id, workspaceId),
          eq(workspaceMembers.user_id, userId)
        )
      )
      .limit(1);
    return (row?.role as Role | undefined) ?? null;
  }

  async listMembers(workspaceId: string): Promise<WorkspaceMember[]> {
    try {
      const rows = await this.db.execute(sql`
        SELECT
          wm.workspace_id,
          wm.user_id,
          wm.role,
          wm.created_at,
          u.email,
          COALESCE(
            ae.display_name,
            u.raw_user_meta_data->>'full_name',
            split_part(u.email, '@', 1)
          ) AS display_name
        FROM workspace_members wm
        LEFT JOIN auth.users u ON u.id = wm.user_id
        LEFT JOIN workspace_allowed_emails ae
          ON ae.workspace_id = wm.workspace_id AND lower(ae.email) = lower(u.email)
        WHERE wm.workspace_id = ${workspaceId}::uuid
        ORDER BY wm.created_at ASC
      `);
      return rows.map((r) => ({
        workspace_id: String(r.workspace_id),
        user_id: String(r.user_id),
        role: String(r.role) as Role,
        email: r.email ? String(r.email) : undefined,
        display_name: r.display_name ? String(r.display_name) : undefined,
        created_at: new Date(r.created_at as string).toISOString(),
      }));
    } catch {
      const rows = await this.db
        .select()
        .from(workspaceMembers)
        .where(eq(workspaceMembers.workspace_id, workspaceId))
        .orderBy(asc(workspaceMembers.created_at));
      return rows.map((r) => ({
        workspace_id: r.workspace_id,
        user_id: r.user_id,
        role: r.role as Role,
        created_at: r.created_at,
      }));
    }
  }

  async createWithOwner(
    input: CreateWorkspaceInput,
    ownerId: string
  ): Promise<Workspace> {
    return this.db.transaction(async (tx) => {
      const [ws] = await tx
        .insert(workspaces)
        .values({ name: input.name, slug: input.slug })
        .returning();
      if (!ws) throw new Error('Failed to insert workspace');

      await tx.insert(workspaceMembers).values({
        workspace_id: ws.id,
        user_id: ownerId,
        role: 'owner',
      });
      return ws;
    });
  }

  async ensureAllowedEmailMembership(userId: string, email: string): Promise<void> {
    const normalized = email.trim().toLowerCase();
    if (!normalized) return;

    const allowed = await this.db
      .select()
      .from(workspaceAllowedEmails)
      .where(sql`lower(${workspaceAllowedEmails.email}) = ${normalized}`);

    for (const entry of allowed) {
      await this.db
        .insert(workspaceMembers)
        .values({
          workspace_id: entry.workspace_id,
          user_id: userId,
          role: entry.role,
        })
        .onConflictDoNothing();
    }
  }

  async isUserAuthorized(userId: string, email: string): Promise<boolean> {
    const existing = await this.db
      .select({ workspace_id: workspaceMembers.workspace_id })
      .from(workspaceMembers)
      .where(eq(workspaceMembers.user_id, userId))
      .limit(1);
    if (existing.length > 0) return true;

    const normalized = email.trim().toLowerCase();
    if (!normalized) return false;
    const allowed = await this.db
      .select({ email: workspaceAllowedEmails.email })
      .from(workspaceAllowedEmails)
      .where(sql`lower(${workspaceAllowedEmails.email}) = ${normalized}`)
      .limit(1);
    return allowed.length > 0;
  }

  async listAllowedEmails(workspaceId: string): Promise<AllowedEmail[]> {
    const rows = await this.db
      .select()
      .from(workspaceAllowedEmails)
      .where(eq(workspaceAllowedEmails.workspace_id, workspaceId))
      .orderBy(asc(workspaceAllowedEmails.created_at));
    return rows.map((r) => ({
      workspace_id: r.workspace_id,
      email: r.email,
      role: r.role as Role,
      display_name: r.display_name,
      created_at: r.created_at,
    }));
  }

  async addAllowedEmail(
    workspaceId: string,
    email: string,
    role: Role,
    displayName?: string | null
  ): Promise<AllowedEmail> {
    const normalized = email.trim().toLowerCase();
    const [row] = await this.db
      .insert(workspaceAllowedEmails)
      .values({
        workspace_id: workspaceId,
        email: normalized,
        role,
        display_name: displayName ?? null,
      })
      .onConflictDoUpdate({
        target: [workspaceAllowedEmails.workspace_id, workspaceAllowedEmails.email],
        set: {
          role,
          ...(displayName !== undefined ? { display_name: displayName } : {}),
        },
      })
      .returning();
    if (!row) throw new Error('Failed to add allowed email');

    // If user already exists in auth.users, grant immediate membership too
    try {
      await this.db.execute(sql`
        INSERT INTO workspace_members (workspace_id, user_id, role)
        SELECT ${workspaceId}::uuid, u.id, ${role}::text
        FROM auth.users u
        WHERE lower(u.email) = ${normalized}
        ON CONFLICT (workspace_id, user_id) DO UPDATE SET role = EXCLUDED.role
      `);
    } catch {
      // Ignore if auth.users is unavailable
    }

    return {
      workspace_id: row.workspace_id,
      email: row.email,
      role: row.role as Role,
      display_name: row.display_name,
      created_at: row.created_at,
    };
  }

  async removeAllowedEmail(workspaceId: string, email: string): Promise<void> {
    await this.db
      .delete(workspaceAllowedEmails)
      .where(
        and(
          eq(workspaceAllowedEmails.workspace_id, workspaceId),
          sql`lower(${workspaceAllowedEmails.email}) = ${email.trim().toLowerCase()}`
        )
      );
  }
}

export class DrizzleProjectRepo implements ProjectRepo {
  constructor(private readonly db: DrizzleDb) {}

  async listByWorkspace(workspaceId: string): Promise<Project[]> {
    return this.db
      .select()
      .from(projects)
      .where(eq(projects.workspace_id, workspaceId))
      .orderBy(asc(projects.created_at));
  }

  async getById(projectId: string): Promise<Project | null> {
    const [row] = await this.db
      .select()
      .from(projects)
      .where(eq(projects.id, projectId))
      .limit(1);
    return row ?? null;
  }

  async createWithStates(
    input: CreateProjectInput,
    stateSpecs: Array<Omit<State, 'id' | 'project_id'>>
  ): Promise<{ project: Project; states: State[] }> {
    return this.db.transaction(async (tx) => {
      const [project] = await tx
        .insert(projects)
        .values({
          workspace_id: input.workspace_id,
          key: input.key,
          name: input.name,
        })
        .returning();
      if (!project) throw new Error('Failed to insert project');

      const insertedStates = await tx
        .insert(states)
        .values(
          stateSpecs.map((s) => ({
            project_id: project.id,
            name: s.name,
            category: s.category,
            color: s.color,
            position: s.position,
          }))
        )
        .returning();

      return {
        project,
        states: insertedStates.map((s) => ({
          ...s,
          category: s.category as StateCategory,
        })),
      };
    });
  }

  async listStates(projectId: string): Promise<State[]> {
    const rows = await this.db
      .select()
      .from(states)
      .where(eq(states.project_id, projectId))
      .orderBy(asc(states.position));
    return rows.map((s) => ({
      ...s,
      category: s.category as StateCategory,
    }));
  }

  async listStatesByWorkspace(workspaceId: string): Promise<State[]> {
    const rows = await this.db
      .select({ state: states })
      .from(states)
      .innerJoin(projects, eq(states.project_id, projects.id))
      .where(eq(projects.workspace_id, workspaceId))
      .orderBy(asc(states.position));
    return rows.map((r) => ({
      ...r.state,
      category: r.state.category as StateCategory,
    }));
  }
}

export class DrizzleIssueRepo implements IssueRepo {
  constructor(private readonly db: DrizzleDb) {}

  async listByProject(projectId: string, updatedSince?: string): Promise<Issue[]> {
    const condition = updatedSince
      ? and(eq(issues.project_id, projectId), gt(issues.updated_at, updatedSince))
      : eq(issues.project_id, projectId);

    const rows = await this.db
      .select({
        issue: issues,
        commentCount: sql<number>`(SELECT count(*)::int FROM issue_comments c WHERE c.issue_id = ${issues.id})`,
      })
      .from(issues)
      .where(condition)
      .orderBy(asc(issues.position), asc(issues.seq_id));
    return rows.map((r) => mapIssueRow(r.issue, Number(r.commentCount ?? 0)));
  }

  async listByWorkspace(workspaceId: string, updatedSince?: string): Promise<Issue[]> {
    const condition = updatedSince
      ? and(eq(issues.workspace_id, workspaceId), gt(issues.updated_at, updatedSince))
      : eq(issues.workspace_id, workspaceId);

    const rows = await this.db
      .select({
        issue: issues,
        commentCount: sql<number>`(SELECT count(*)::int FROM issue_comments c WHERE c.issue_id = ${issues.id})`,
      })
      .from(issues)
      .where(condition)
      .orderBy(asc(issues.position), asc(issues.seq_id));
    return rows.map((r) => mapIssueRow(r.issue, Number(r.commentCount ?? 0)));
  }

  async getById(issueId: string): Promise<Issue | null> {
    const [row] = await this.db
      .select()
      .from(issues)
      .where(eq(issues.id, issueId))
      .limit(1);
    return row ? mapIssueRow(row) : null;
  }

  async getLastPositionInState(
    projectId: string,
    stateId: string
  ): Promise<string | null> {
    const [row] = await this.db
      .select({ position: issues.position })
      .from(issues)
      .where(and(eq(issues.project_id, projectId), eq(issues.state_id, stateId)))
      .orderBy(desc(issues.position))
      .limit(1);
    return row?.position ?? null;
  }

  async createAtomic(params: AtomicCreateIssueParams): Promise<Issue> {
    // Calls Postgres create_issue_atomic() for collision-free seq_id allocation
    const result = await this.db.execute(sql`
      SELECT * FROM create_issue_atomic(
        ${params.project_id}::uuid,
        ${params.title}::text,
        ${params.state_id}::uuid,
        ${params.position}::text,
        ${params.created_by}::uuid,
        ${params.description_md ?? ''}::text,
        ${params.priority ?? 'none'}::text,
        ${params.assignee_id ?? null}::uuid
      )
    `);

    const rawRow = result[0] as unknown as typeof issues.$inferSelect | undefined;
    if (!rawRow) {
      throw new Error('create_issue_atomic returned no row');
    }

    // Apply optional fields (due_date, labels, git_branch, pr_url) in the same flow if provided
    const hasExtra =
      params.due_date !== null ||
      (params.labels && params.labels.length > 0) ||
      params.git_branch !== null ||
      params.pr_url !== null;

    if (!hasExtra) {
      return mapIssueRow(rawRow);
    }

    const [patched] = await this.db
      .update(issues)
      .set({
        due_date: params.due_date ?? null,
        labels: params.labels ?? [],
        git_branch: params.git_branch ?? null,
        pr_url: params.pr_url ?? null,
      })
      .where(eq(issues.id, rawRow.id))
      .returning();

    return mapIssueRow(patched ?? rawRow);
  }

  async updateOptimistic(
    issueId: string,
    input: UpdateIssueInput
  ): Promise<Issue | null> {
    const { expectedVersion, ...fields } = input;
    const setValues: Partial<typeof issues.$inferInsert> = {};

    if (fields.title !== undefined) setValues.title = fields.title;
    if (fields.description_md !== undefined)
      setValues.description_md = fields.description_md;
    if (fields.state_id !== undefined) setValues.state_id = fields.state_id;
    if (fields.priority !== undefined) setValues.priority = fields.priority;
    if (fields.assignee_id !== undefined) setValues.assignee_id = fields.assignee_id;
    if (fields.position !== undefined) setValues.position = fields.position;
    if (fields.due_date !== undefined) setValues.due_date = fields.due_date;
    if (fields.labels !== undefined) setValues.labels = fields.labels;
    if (fields.git_branch !== undefined) setValues.git_branch = fields.git_branch;
    if (fields.pr_url !== undefined) setValues.pr_url = fields.pr_url;

    // Trigger trg_issues_bump automatically bumps version and updated_at on UPDATE
    const [updated] = await this.db
      .update(issues)
      .set(setValues)
      .where(and(eq(issues.id, issueId), eq(issues.version, expectedVersion)))
      .returning();

    return updated ? mapIssueRow(updated) : null;
  }

  async delete(issueId: string): Promise<boolean> {
    const deleted = await this.db
      .delete(issues)
      .where(eq(issues.id, issueId))
      .returning({ id: issues.id });
    return deleted.length > 0;
  }
}

export class DrizzleCommentRepo implements CommentRepo {
  constructor(private readonly db: DrizzleDb) {}

  async listByIssue(issueId: string): Promise<IssueComment[]> {
    try {
      const rows = await this.db.execute(sql`
        SELECT
          c.id,
          c.issue_id,
          c.author_id,
          c.body_md,
          c.created_at,
          COALESCE(u.raw_user_meta_data->>'full_name', split_part(u.email, '@', 1)) AS author_name
        FROM issue_comments c
        LEFT JOIN auth.users u ON u.id = c.author_id
        WHERE c.issue_id = ${issueId}::uuid
        ORDER BY c.created_at ASC
      `);
      return rows.map((r) => ({
        id: String(r.id),
        issue_id: String(r.issue_id),
        author_id: String(r.author_id),
        author_name: r.author_name ? String(r.author_name) : undefined,
        body_md: String(r.body_md),
        created_at: new Date(r.created_at as string).toISOString(),
      }));
    } catch {
      return this.db
        .select()
        .from(issueComments)
        .where(eq(issueComments.issue_id, issueId))
        .orderBy(asc(issueComments.created_at));
    }
  }

  async create(
    issueId: string,
    authorId: string,
    bodyMd: string
  ): Promise<IssueComment> {
    const [created] = await this.db
      .insert(issueComments)
      .values({
        issue_id: issueId,
        author_id: authorId,
        body_md: bodyMd,
      })
      .returning();
    if (!created) throw new Error('Failed to create comment');
    return created;
  }
}

export class DrizzleHealthPort implements HealthPort {
  constructor(private readonly db: DrizzleDb) {}

  async ping(): Promise<boolean> {
    await this.db.execute(sql`SELECT 1`);
    return true;
  }
}
