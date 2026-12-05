import type { ComponentProps } from 'react';
import { Camera, ImagePlus } from 'lucide-react';

type PhotoPickerProps = Partial<Pick<ComponentProps<'input'>,
  'id' | 'accept' | 'multiple' | 'capture' | 'disabled' | 'aria-describedby' | 'aria-label'>> &
  Required<Pick<ComponentProps<'input'>, 'onChange'>> & {
  label: string;
  compact?: boolean;
};

export function PhotoPicker({ label, compact = false, ...input }: PhotoPickerProps) {
  const Icon = input.capture ? Camera : ImagePlus;
  return (
    <label className={`flex min-h-11 cursor-pointer items-center justify-center gap-2 rounded-xl text-sm font-semibold
      focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-emerald-700
      has-disabled:cursor-not-allowed has-disabled:opacity-60
      ${compact ? 'bg-emerald-800 px-3 text-white hover:bg-emerald-900'
        : 'w-full border-2 border-dashed border-emerald-500 bg-emerald-50 px-3 py-3 text-emerald-900 hover:bg-emerald-100'}`}>
      <Icon size={18} className="shrink-0" aria-hidden="true" />
      <span>{label}</span>
      <input {...input} type="file" className="sr-only" />
    </label>
  );
}
