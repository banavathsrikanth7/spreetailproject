import type { CoverKey, GroupType } from '../types/domain.ts';

export const AUTH_HERO_IMAGE = '/src/assets/images/spreetail_auth_hero_1797835375709.jpg';

export const GROUP_COVER_IMAGES: Record<Exclude<CoverKey, 'none'>, string> = {
  trip: '/src/assets/images/group_cover_trip_1797835376068.jpg',
  home: '/src/assets/images/group_cover_home_1797835375849.jpg',
  friends: '/src/assets/images/group_cover_friends_1797835375833.jpg',
};

export function defaultCoverForGroupType(type: GroupType): CoverKey {
  switch (type) {
    case 'Trip':
      return 'trip';
    case 'Home':
    case 'Family':
    case 'Couple':
      return 'home';
    case 'Friends':
    case 'Office':
      return 'friends';
    default:
      return 'none';
  }
}

export function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
}
