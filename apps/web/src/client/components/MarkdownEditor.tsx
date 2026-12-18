import { useEffect, useState } from 'react';
import { EditorContent, useEditor } from '@tiptap/react';
import StarterKit from '@tiptap/starter-kit';
import Placeholder from '@tiptap/extension-placeholder';
import { Bold, Code, Eye, Italic, List, Pencil } from 'lucide-react';
import { MarkdownRenderer } from './MarkdownRenderer';

interface MarkdownEditorProps {
  value: string;
  onChange: (nextMarkdown: string) => void;
  placeholder?: string;
  minHeightClass?: string;
}

function markdownToSimpleHtml(md: string): string {
  if (!md) return '';
  return md
    .split('\n\n')
    .map((block) => `<p>${block.replace(/\n/g, '<br/>')}</p>`)
    .join('');
}

function htmlToPlainMarkdown(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const lines: string[] = [];

  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) return node.textContent ?? '';
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as HTMLElement;
    const tag = el.tagName.toLowerCase();
    const inner = Array.from(el.childNodes).map(walk).join('');

    if (tag === 'strong' || tag === 'b') return `**${inner}**`;
    if (tag === 'em' || tag === 'i') return `*${inner}*`;
    if (tag === 'code') return `\`${inner}\``;
    if (tag === 'pre') return `\n\`\`\`\n${el.textContent ?? ''}\n\`\`\`\n`;
    if (tag === 'br') return '\n';
    if (tag === 'li') return `- ${inner}\n`;
    if (tag === 'ul' || tag === 'ol') return `${inner}\n`;
    if (tag === 'p') return `${inner}\n\n`;
    return inner;
  };

  for (const child of Array.from(doc.body.childNodes)) {
    lines.push(walk(child));
  }

  return lines.join('').replace(/\n{3,}/g, '\n\n').trim();
}

export function MarkdownEditor({
  value,
  onChange,
  placeholder = 'Write Markdown or formatted notes...',
  minHeightClass = 'min-h-[120px]',
}: MarkdownEditorProps) {
  const [mode, setMode] = useState<'rich' | 'raw' | 'preview'>('raw');

  const editor = useEditor({
    extensions: [
      StarterKit,
      Placeholder.configure({ placeholder }),
    ],
    content: markdownToSimpleHtml(value),
    onUpdate: ({ editor: ed }) => {
      onChange(htmlToPlainMarkdown(ed.getHTML()));
    },
  });

  useEffect(() => {
    if (editor && mode === 'rich') {
      const current = htmlToPlainMarkdown(editor.getHTML());
      if (current !== value) {
        editor.commands.setContent(markdownToSimpleHtml(value));
      }
    }
  }, [value, mode, editor]);

  return (
    <div className="rounded-lg border border-zinc-800 bg-zinc-900/70 overflow-hidden">
      <div className="flex items-center justify-between border-b border-zinc-800 px-2.5 py-1.5 bg-zinc-900">
        <div className="flex items-center gap-1">
          {mode === 'rich' && editor && (
            <>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBold().run()}
                className={`p-1 rounded hover:bg-zinc-800 ${editor.isActive('bold') ? 'text-indigo-400 bg-zinc-800' : 'text-zinc-400'}`}
                title="Bold"
              >
                <Bold className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleItalic().run()}
                className={`p-1 rounded hover:bg-zinc-800 ${editor.isActive('italic') ? 'text-indigo-400 bg-zinc-800' : 'text-zinc-400'}`}
                title="Italic"
              >
                <Italic className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleCode().run()}
                className={`p-1 rounded hover:bg-zinc-800 ${editor.isActive('code') ? 'text-indigo-400 bg-zinc-800' : 'text-zinc-400'}`}
                title="Inline code"
              >
                <Code className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => editor.chain().focus().toggleBulletList().run()}
                className={`p-1 rounded hover:bg-zinc-800 ${editor.isActive('bulletList') ? 'text-indigo-400 bg-zinc-800' : 'text-zinc-400'}`}
                title="Bullet list"
              >
                <List className="h-3.5 w-3.5" />
              </button>
            </>
          )}
          {mode !== 'rich' && (
            <span className="text-[11px] font-medium text-zinc-500 px-1">
              {mode === 'raw' ? 'Markdown' : 'Sanitized Preview'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-1 text-xs">
          <button
            type="button"
            onClick={() => setMode('raw')}
            className={`px-2 py-0.5 rounded ${mode === 'raw' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            MD
          </button>
          <button
            type="button"
            onClick={() => setMode('rich')}
            className={`flex items-center gap-1 px-2 py-0.5 rounded ${mode === 'rich' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            <Pencil className="h-3 w-3" /> Rich
          </button>
          <button
            type="button"
            onClick={() => setMode('preview')}
            className={`flex items-center gap-1 px-2 py-0.5 rounded ${mode === 'preview' ? 'bg-zinc-800 text-zinc-100' : 'text-zinc-400 hover:text-zinc-200'}`}
          >
            <Eye className="h-3 w-3" /> Preview
          </button>
        </div>
      </div>

      {mode === 'raw' && (
        <textarea
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className={`w-full bg-transparent p-3 text-sm text-zinc-200 placeholder:text-zinc-500 focus:outline-none resize-y ${minHeightClass}`}
        />
      )}

      {mode === 'rich' && (
        <div className={`tiptap-editor p-3 text-sm text-zinc-200 ${minHeightClass}`}>
          <EditorContent editor={editor} />
        </div>
      )}

      {mode === 'preview' && (
        <div className={`p-3 ${minHeightClass}`}>
          <MarkdownRenderer content={value} />
        </div>
      )}
    </div>
  );
}
