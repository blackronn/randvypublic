export interface Staff {
  id: string;
  businessId: string;
  userId: string;
  title: string | null;
  bio: string | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}
