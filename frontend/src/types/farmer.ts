export interface FarmSummary {
  id: string;
  name: string;
  location?: string;
  areaHectares?: number;
}

export interface Farmer {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  isActive: boolean;
  farmsCount: number;
  farms: FarmSummary[];
  createdAt: string;
}

export interface CreateFarmerInput {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  password: string;
  initialFarmName?: string;
  initialFarmLocation?: string;
  initialFarmArea?: number;
}

export interface UpdateFarmerInput {
  firstName: string;
  lastName: string;
  email: string;
  phoneNumber?: string;
  isActive: boolean;
  newPassword?: string;
  farmName?: string;
  farmLocation?: string;
  farmArea?: number;
}
