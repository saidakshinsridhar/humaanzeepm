import { useMemo, useState } from 'react';
import {
  createColumnHelper,
  flexRender,
  getCoreRowModel,
  getSortedRowModel,
  useReactTable,
  type SortingState,
} from '@tanstack/react-table';
import {
  formatIssueKey,
  type Issue,
  type Project,
  type State,
  type WorkspaceMember,
} from '@humanzee/core';
import { ArrowUpDown, ExternalLink, GitBranch } from 'lucide-react';
import { PriorityBadge } from './PriorityBadge';

interface ListViewProps {
  project: Project;
  states: State[];
  issues: Issue[];
  members: WorkspaceMember[];
  onSelectIssue: (issue: Issue) => void;
}

const columnHelper = createColumnHelper<Issue>();

export function ListView({
  project,
  states,
  issues,
  members,
  onSelectIssue,
}: ListViewProps) {
  const [sorting, setSorting] = useState<SortingState>([
    { id: 'seq_id', desc: true },
  ]);

  const stateMap = useMemo(() => new Map(states.map((s) => [s.id, s])), [states]);
  const memberMap = useMemo(
    () => new Map(members.map((m) => [m.user_id, m])),
    [members]
  );

  const columns = useMemo(
    () => [
      columnHelper.accessor('seq_id', {
        header: 'Key',
        cell: (info) => (
          <span className="font-mono text-xs text-zinc-400">
            {formatIssueKey(project.key, info.getValue())}
          </span>
        ),
      }),
      columnHelper.accessor('title', {
        header: 'Title',
        cell: (info) => {
          const row = info.row.original;
          return (
            <div className="flex items-center gap-2 min-w-0">
              <span className="font-medium text-zinc-100 truncate max-w-[360px]">
                {info.getValue()}
              </span>
              {row.git_branch && (
                <span className="hidden xl:inline-flex items-center gap-1 rounded bg-zinc-800 px-1.5 py-0.5 text-[10px] text-indigo-300">
                  <GitBranch className="h-2.5 w-2.5" />
                  {row.git_branch}
                </span>
              )}
              {row.pr_url && (
                <a
                  href={row.pr_url}
                  target="_blank"
                  rel="noreferrer"
                  onClick={(e) => e.stopPropagation()}
                  className="text-zinc-400 hover:text-indigo-300"
                  title="Open PR"
                >
                  <ExternalLink className="h-3 w-3" />
                </a>
              )}
            </div>
          );
        },
      }),
      columnHelper.accessor('state_id', {
        header: 'State',
        cell: (info) => {
          const st = stateMap.get(info.getValue());
          return (
            <span className="inline-flex items-center gap-1.5 text-xs text-zinc-300">
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: st?.color ?? '#64748b' }}
              />
              {st?.name ?? 'Unknown'}
            </span>
          );
        },
      }),
      columnHelper.accessor('priority', {
        header: 'Priority',
        cell: (info) => <PriorityBadge priority={info.getValue()} />,
      }),
      columnHelper.accessor('assignee_id', {
        header: 'Assignee',
        cell: (info) => {
          const uid = info.getValue();
          if (!uid) return <span className="text-xs text-zinc-600">Unassigned</span>;
          const m = memberMap.get(uid);
          return (
            <span className="text-xs text-zinc-300">
              {m?.display_name ?? m?.email ?? uid.slice(0, 8)}
            </span>
          );
        },
      }),
      columnHelper.accessor('due_date', {
        header: 'Due Date',
        cell: (info) => (
          <span className="text-xs text-zinc-400">
            {info.getValue() ?? '—'}
          </span>
        ),
      }),
      columnHelper.accessor('version', {
        header: 'Ver',
        cell: (info) => (
          <span className="font-mono text-xs text-zinc-500">v{info.getValue()}</span>
        ),
      }),
    ],
    [project.key, stateMap, memberMap]
  );

  const table = useReactTable({
    data: issues,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
    getCoreRowModel: getCoreRowModel(),
    getSortedRowModel: getSortedRowModel(),
  });

  return (
    <div className="rounded-xl border border-zinc-800 bg-zinc-900/40 overflow-hidden">
      <div className="overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="border-b border-zinc-800 bg-zinc-900/90 text-[11px] font-semibold uppercase tracking-wider text-zinc-400"
              >
                {headerGroup.headers.map((header) => (
                  <th
                    key={header.id}
                    onClick={header.column.getToggleSortingHandler()}
                    className="px-4 py-3 cursor-pointer select-none hover:text-zinc-200"
                  >
                    <div className="inline-flex items-center gap-1">
                      {flexRender(
                        header.column.columnDef.header,
                        header.getContext()
                      )}
                      <ArrowUpDown className="h-3 w-3 opacity-50" />
                    </div>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-zinc-800/70 text-sm">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="px-4 py-10 text-center text-zinc-500">
                  No matching issues found.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr
                  key={row.id}
                  onClick={() => onSelectIssue(row.original)}
                  className="hover:bg-zinc-800/40 cursor-pointer transition-colors"
                >
                  {row.getVisibleCells().map((cell) => (
                    <td key={cell.id} className="px-4 py-3 whitespace-nowrap">
                      {flexRender(cell.column.columnDef.cell, cell.getContext())}
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
