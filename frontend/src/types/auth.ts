export interface User {
  id: string;
  firstName: string;
  lastName: string;
  email: string;
  role: 'Admin' | 'Farmer';
  department?: string;
  phoneNumber?: string;
  mustChangePassword?: boolean;
}

export interface LoginResponse {
  message: string;
  user: User;
}

export interface ForgotPasswordResponse {
  message: string;
  devToken?: string;
}

export interface MessageResponse {
  message: string;
}
