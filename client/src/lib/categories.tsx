import {
  UtensilsCrossed,
  PartyPopper,
  Store,
  Boxes,
  Scissors,
  Wrench,
  ChefHat,
  Bike,
  Package,
  GraduationCap,
  Laptop,
  Megaphone,
  Sparkles,
  Car,
  Briefcase,
  type LucideIcon,
} from 'lucide-react';

export const CATEGORY_ICON: Record<string, LucideIcon> = {
  catering: UtensilsCrossed,
  event: PartyPopper,
  retail: Store,
  wholesale: Boxes,
  salon: Scissors,
  mechanic: Wrench,
  restaurant: ChefHat,
  delivery: Bike,
  warehouse: Package,
  tutor: GraduationCap,
  office: Laptop,
  promo: Megaphone,
  cleaning: Sparkles,
  valet: Car,
};

export function CategoryIcon({ id, className = 'h-4 w-4' }: { id: string; className?: string }) {
  const Icon = CATEGORY_ICON[id] || Briefcase;
  return <Icon className={className} aria-hidden />;
}
