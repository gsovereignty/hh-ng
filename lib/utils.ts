// lib/utils.ts
// Utility for merging Tailwind/NativeWind class names.
// Used by shadcn/react-native-reusables components (Avatar, Badge, Progress, Text).
import { clsx, type ClassValue } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
