import {
  FileArchive,
  FileAudio,
  FileCode2,
  FileImage,
  FileSpreadsheet,
  FileText,
  FileVideo,
  Folder,
  type LucideIcon,
} from 'lucide-react';
import { cn } from '@/lib/utils';

const ICONS: Record<string, LucideIcon> = {
  Documents: FileText,
  Spreadsheets: FileSpreadsheet,
  'Structured Data': FileCode2,
  Images: FileImage,
  Audio: FileAudio,
  Videos: FileVideo,
  Archives: FileArchive,
  'Other Files': FileText,
};

export function FileTypeIcon({
  category,
  isFolder = false,
  className,
}: {
  category?: string;
  isFolder?: boolean;
  className?: string;
}) {
  const Icon = isFolder ? Folder : ICONS[category ?? ''] ?? FileText;
  return (
    <span
      className={cn(
        'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-canvas',
        isFolder ? 'text-chart-amber' : 'text-brand',
        className,
      )}
    >
      <Icon size={15} strokeWidth={1.8} />
    </span>
  );
}
