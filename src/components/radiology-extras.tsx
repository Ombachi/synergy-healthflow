import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FileText } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";

const isPdf = (path: string) => /\.pdf$/i.test(path);

/** Small preview of a stored study; click opens it full size. Links are short-lived and never stored. */
export function ImagingThumb({ path, label }: { path: string; label: string }) {
  const [open, setOpen] = useState(false);
  const url = useQuery({
    queryKey: ["imaging-signed-url", path],
    staleTime: 45 * 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.storage.from("imaging-files").createSignedUrl(path, 60 * 60);
      if (error) throw error;
      return data.signedUrl;
    },
  });
  if (url.isPending) return <div className="h-12 w-12 animate-pulse rounded border bg-muted" aria-label="Loading image" />;
  if (url.isError || !url.data) return <span className="text-xs text-muted-foreground">Image unavailable</span>;
  if (isPdf(path)) {
    return (
      <a href={url.data} target="_blank" rel="noreferrer" className="inline-flex h-12 items-center gap-1 rounded border px-2 text-xs text-primary hover:bg-muted">
        <FileText className="h-4 w-4" /> Open PDF
      </a>
    );
  }
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="h-12 w-12 shrink-0 overflow-hidden rounded border bg-black focus-visible:ring-3 focus-visible:ring-ring" aria-label={`Enlarge image: ${label}`}>
        <img src={url.data} alt={label} loading="lazy" className="h-full w-full object-cover" />
      </button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[92vh] max-w-5xl overflow-auto">
          <DialogHeader><DialogTitle>{label}</DialogTitle></DialogHeader>
          <div className="flex justify-center rounded bg-black">
            <img src={url.data} alt={label} className="max-h-[78vh] w-auto object-contain" />
          </div>
          <DialogFooter>
            <Button asChild variant="outline"><a href={url.data} target="_blank" rel="noreferrer">Open in new tab</a></Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}

export const RADIOLOGY_MODALITIES = ["X-ray", "Ultrasound", "CT", "MRI"] as const;
