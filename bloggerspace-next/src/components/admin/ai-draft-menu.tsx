import { MoreHorizontal } from "lucide-react";
import { Spinner } from "@/components/ui/spinner";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";

/** Writing comes first here. Help from an AI tool is an option in a menu, and has to be recorded below the text. */
export function AiDraftMenu({ busy, disabled, onDraft }: { busy: boolean; disabled: boolean; onDraft: () => void }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button type="button" size="sm" variant="ghost" className="h-8 px-2" aria-label="Other options" disabled={busy}>{busy ? <><Spinner />Generating…</> : <MoreHorizontal className="size-4" />}</Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem disabled={disabled} onSelect={onDraft}>Draft from the title with AI</DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
