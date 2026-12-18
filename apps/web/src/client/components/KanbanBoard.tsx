import { useMemo, useState } from 'react';
import {
  DndContext,
  DragOverlay,
  PointerSensor,
  closestCorners,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
  type DragStartEvent,
} from '@dnd-kit/core';
import {
  SortableContext,
  useSortable,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import {
  comparePositions,
  computePositionBetween,
  formatIssueKey,
  type Issue,
  type Project,
  type State,
  type WorkspaceMember,
} from '@humanzee/core';
import { Calendar, GitBranch, Plus } from 'lucide-react';
import { PriorityBadge } from './PriorityBadge';

interface KanbanBoardProps {
  project: Project;
  states: State[];
  issues: Issue[];
  members: WorkspaceMember[];
  onMoveIssue: (issue: Issue, targetStateId: string, targetPosition: string) => void;
  onSelectIssue: (issue: Issue) => void;
  onCreateInState: (stateId: string) => void;
}

function KanbanCard({
  issue,
  projectKey,
  members,
  onSelect,
  isOverlay = false,
}: {
  issue: Issue;
  projectKey: string;
  members: WorkspaceMember[];
  onSelect?: () => void;
  isOverlay?: boolean;
}) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } =
    useSortable({
      id: issue.id,
      data: { type: 'issue', issue },
    });

  const style = {
    transform: CSS.Translate.toString(transform),
    transition,
  };

  const assignee = members.find((m) => m.user_id === issue.assignee_id);
  const issueKey = formatIssueKey(projectKey, issue.seq_id);

  return (
    <div
      ref={setNodeRef}
      style={style}
      {...attributes}
      {...listeners}
      onClick={onSelect}
      className={`group rounded-lg border border-zinc-800/90 bg-zinc-900/95 p-3 shadow-sm transition hover:border-zinc-700 cursor-grab active:cursor-grabbing ${
        isDragging ? 'opacity-40' : ''
      } ${isOverlay ? 'ring-2 ring-indigo-500 shadow-xl rotate-1' : ''}`}
    >
      <div className="flex items-center justify-between gap-2 mb-1.5">
        <span className="font-mono text-[11px] font-medium text-zinc-400">
          {issueKey}
        </span>
        <PriorityBadge priority={issue.priority} compact />
      </div>

      <p className="text-sm font-medium text-zinc-100 leading-snug line-clamp-2 mb-2.5">
        {issue.title}
      </p>

      {issue.labels.length > 0 && (
        <div className="flex flex-wrap gap-1 mb-2.5">
          {issue.labels.slice(0, 3).map((label) => (
            <span
              key={label}
              className="rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] font-medium text-zinc-300"
            >
              {label}
            </span>
          ))}
        </div>
      )}

      <div className="flex items-center justify-between text-[11px] text-zinc-500 pt-1 border-t border-zinc-800/70">
        <div className="flex items-center gap-2 min-w-0">
          {issue.git_branch && (
            <span className="inline-flex items-center gap-1 truncate max-w-[115px] text-indigo-300/80">
              <GitBranch className="h-3 w-3 shrink-0" />
              <span className="truncate">{issue.git_branch}</span>
            </span>
          )}
          {issue.due_date && (
            <span className="inline-flex items-center gap-1 shrink-0">
              <Calendar className="h-3 w-3" />
              {issue.due_date}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <span className="text-[10px] text-zinc-600">v{issue.version}</span>
          {assignee && (
            <span
              className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-indigo-500/20 text-[10px] font-semibold text-indigo-300 border border-indigo-500/30"
              title={assignee.display_name ?? assignee.email ?? assignee.user_id}
            >
              {(assignee.display_name ?? assignee.email ?? 'U')[0]!.toUpperCase()}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function KanbanColumn({
  state,
  projectKey,
  issues,
  members,
  onSelectIssue,
  onCreateInState,
}: {
  state: State;
  projectKey: string;
  issues: Issue[];
  members: WorkspaceMember[];
  onSelectIssue: (issue: Issue) => void;
  onCreateInState: (stateId: string) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `column:${state.id}`,
    data: { type: 'column', stateId: state.id },
  });

  return (
    <div className="flex w-76 shrink-0 flex-col rounded-xl border border-zinc-800/80 bg-zinc-950/60">
      <div className="flex items-center justify-between px-3 py-2.5 border-b border-zinc-800/70">
        <div className="flex items-center gap-2">
          <span
            className="h-2.5 w-2.5 rounded-full"
            style={{ backgroundColor: state.color }}
          />
          <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-200">
            {state.name}
          </h3>
          <span className="rounded-full bg-zinc-800 px-1.5 py-0.5 text-[11px] font-medium text-zinc-400">
            {issues.length}
          </span>
        </div>
        <button
          type="button"
          onClick={() => onCreateInState(state.id)}
          className="rounded p-1 text-zinc-400 hover:bg-zinc-800 hover:text-zinc-100"
          title={`Add issue to ${state.name}`}
        >
          <Plus className="h-3.5 w-3.5" />
        </button>
      </div>

      <div
        ref={setNodeRef}
        className={`flex-1 space-y-2 p-2.5 min-h-[240px] transition-colors ${
          isOver ? 'bg-indigo-500/5' : ''
        }`}
      >
        <SortableContext
          items={issues.map((i) => i.id)}
          strategy={verticalListSortingStrategy}
        >
          {issues.map((issue) => (
            <KanbanCard
              key={issue.id}
              issue={issue}
              projectKey={projectKey}
              members={members}
              onSelect={() => onSelectIssue(issue)}
            />
          ))}
        </SortableContext>
      </div>
    </div>
  );
}

export function KanbanBoard({
  project,
  states,
  issues,
  members,
  onMoveIssue,
  onSelectIssue,
  onCreateInState,
}: KanbanBoardProps) {
  const [activeIssue, setActiveIssue] = useState<Issue | null>(null);

  const sensors = useSensors(
    useSensor(PointerSensor, {
      activationConstraint: { distance: 5 },
    })
  );

  const issuesByState = useMemo(() => {
    const grouped = new Map<string, Issue[]>();
    for (const s of states) {
      grouped.set(s.id, []);
    }
    for (const issue of issues) {
      const list = grouped.get(issue.state_id) ?? [];
      list.push(issue);
      grouped.set(issue.state_id, list);
    }
    for (const [key, list] of grouped.entries()) {
      list.sort((a, b) => comparePositions(a.position, b.position) || a.seq_id - b.seq_id);
      grouped.set(key, list);
    }
    return grouped;
  }, [states, issues]);

  const handleDragStart = (event: DragStartEvent) => {
    const found = issues.find((i) => i.id === event.active.id);
    setActiveIssue(found ?? null);
  };

  const handleDragEnd = (event: DragEndEvent) => {
    setActiveIssue(null);
    const { active, over } = event;
    if (!over) return;

    const draggedIssue = issues.find((i) => i.id === active.id);
    if (!draggedIssue) return;

    const overId = String(over.id);
    let targetStateId = draggedIssue.state_id;
    let targetIndex = -1;

    if (overId.startsWith('column:')) {
      targetStateId = overId.slice('column:'.length);
      const col = issuesByState.get(targetStateId) ?? [];
      targetIndex = col.length;
    } else {
      const overIssue = issues.find((i) => i.id === overId);
      if (!overIssue) return;
      targetStateId = overIssue.state_id;
      const col = (issuesByState.get(targetStateId) ?? []).filter(
        (i) => i.id !== draggedIssue.id
      );
      targetIndex = col.findIndex((i) => i.id === overIssue.id);
      if (targetIndex === -1) targetIndex = col.length;
    }

    const colWithoutDragged = (issuesByState.get(targetStateId) ?? []).filter(
      (i) => i.id !== draggedIssue.id
    );
    const clampedIndex = Math.max(0, Math.min(targetIndex, colWithoutDragged.length));
    const beforePos =
      clampedIndex > 0 ? colWithoutDragged[clampedIndex - 1]?.position ?? null : null;
    const afterPos =
      clampedIndex < colWithoutDragged.length
        ? colWithoutDragged[clampedIndex]?.position ?? null
        : null;

    const newPosition = computePositionBetween(beforePos, afterPos);

    if (
      targetStateId === draggedIssue.state_id &&
      newPosition === draggedIssue.position
    ) {
      return;
    }

    onMoveIssue(draggedIssue, targetStateId, newPosition);
  };

  return (
    <DndContext
      sensors={sensors}
      collisionDetection={closestCorners}
      onDragStart={handleDragStart}
      onDragEnd={handleDragEnd}
    >
      <div className="flex gap-4 overflow-x-auto pb-4 h-full items-start">
        {states.map((state) => (
          <KanbanColumn
            key={state.id}
            state={state}
            projectKey={project.key}
            issues={issuesByState.get(state.id) ?? []}
            members={members}
            onSelectIssue={onSelectIssue}
            onCreateInState={onCreateInState}
          />
        ))}
      </div>

      <DragOverlay>
        {activeIssue ? (
          <KanbanCard
            issue={activeIssue}
            projectKey={project.key}
            members={members}
            isOverlay
          />
        ) : null}
      </DragOverlay>
    </DndContext>
  );
}
