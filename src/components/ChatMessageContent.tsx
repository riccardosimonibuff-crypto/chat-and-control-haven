import { ExternalLink, Globe } from "lucide-react";
import { readMessageContent } from "@/lib/web-content";

export function ChatMessageContent({ content }: { content: string }) {
  const message = readMessageContent(content);
  return <div className="min-w-0">
    <p className="mt-1 whitespace-pre-wrap break-words text-base leading-snug">{message.text}</p>
    {!!message.sources.length && <ul aria-label="Fonti web" className="mt-3 space-y-1 border-t border-primary/20 pt-2">
      {message.sources.map((source) => <li key={source.url}>
        <a href={source.url} target="_blank" rel="noopener noreferrer" className="flex min-w-0 items-start gap-2 py-1 text-sm text-primary underline-offset-4 hover:underline">
          <Globe className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span className="min-w-0 break-words">{source.title}</span>
          <ExternalLink className="mt-0.5 h-3 w-3 shrink-0" />
        </a>
      </li>)}
    </ul>}
    {message.searchSuggestions.map((html, index) => <iframe
      key={index}
      title={`Suggerimenti Google Search ${index + 1}`}
      srcDoc={html}
      sandbox="allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      className="mt-2 h-40 w-full border-0 bg-background"
    />)}
  </div>;
}
