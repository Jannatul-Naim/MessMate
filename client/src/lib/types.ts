export interface User {
  id: number;
  email: string;
  name: string;
  avatarUrl: string | null;
  phone: string | null;
  sharePhone: boolean;
}

export interface MyFlat {
  id: number;
  name: string;
  currency: string;
  role: 'admin' | 'member';
  building: { id: number; name: string; area: string };
  today: string;
  currentMonth: string;
  createdMonth: string;
}

export interface Me {
  user: User;
  flat: MyFlat | null;
}

export interface Member {
  userId: number;
  name: string;
  avatarUrl: string | null;
  phone: string | null;
  role: 'admin' | 'member';
  rotationOrder: number;
  joinedAt: string;
}

export interface FlatDetail {
  flat: {
    id: number;
    name: string;
    currency: string;
    timezone: string;
    inviteCode: string;
    createdMonth: string;
  };
  building: { id: number; name: string; address: string; area: string };
  role: 'admin' | 'member';
  today: string;
  currentMonth: string;
  members: Member[];
  managers: { month: string; userId: number | null }[];
}

export interface Participant {
  userId: number;
  name: string;
  avatarUrl: string | null;
  active: boolean;
}

export interface MemberLedger {
  userId: number;
  name: string;
  meals: number;
  mealCost: number;
  sharedCost: number;
  deposits: number;
  paidOutOfPocket: number;
  totalCost: number;
  balance: number;
}

export interface Deposit {
  id: number;
  userId: number;
  date: string;
  amount: number;
  note: string;
  createdBy: number;
}

export interface Expense {
  id: number;
  date: string;
  category: 'market' | 'shared';
  description: string;
  amount: number;
  paidBy: number | null;
  createdBy: number;
}

export interface MonthData {
  month: string;
  today: string;
  currency: string;
  closed: boolean;
  managerId: number | null;
  canManage: boolean;
  isAdmin: boolean;
  participants: Participant[];
  meals: { userId: number; date: string; count: number }[];
  deposits: Deposit[];
  expenses: Expense[];
  market: { date: string; userId: number }[];
  ledger: {
    totalMeals: number;
    marketCost: number;
    sharedCost: number;
    mealRate: number;
    totalDeposits: number;
    fundSpent: number;
    cashInHand: number;
    members: MemberLedger[];
  };
}

export interface Notice {
  id: number;
  body: string;
  createdAt: string;
  userId: number;
  author: string;
}

export interface BuildingSummary {
  id: number;
  name: string;
  address: string;
  area: string;
  flatCount: number;
}

export interface BuildingDetail {
  building: { id: number; name: string; address: string; area: string };
  isResident: boolean;
  flats: {
    id: number;
    name: string;
    isMine: boolean;
    memberCount: number;
    members: { userId: number; name: string; avatarUrl: string | null; phone: string | null }[];
  }[];
}

export type ListingKind = 'offer' | 'wanted';
export type ListingType = 'seat' | 'room' | 'flat';
export type Gender = 'male' | 'female' | 'any';

export interface Listing {
  id: number;
  kind: ListingKind;
  type: ListingType;
  title: string;
  area: string;
  address: string;
  rent: number;
  availableFrom: string;
  gender: Gender;
  description: string;
  contactPhone: string;
  buildingId: number | null;
  buildingName: string | null;
  status: 'active' | 'closed';
  createdAt: string;
  updatedAt: string;
  owner: { userId: number; name: string; avatarUrl: string | null };
  isMine: boolean;
}
