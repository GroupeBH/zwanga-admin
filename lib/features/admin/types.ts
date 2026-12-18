export type MetricTone = "neutral" | "success" | "warning" | "danger";

export interface MetricCard {
  id: string;
  label: string;
  value: string;
  helper: string;
  tone: MetricTone;
}

export interface PlatformUserStats {
  totalUsers: number;
  drivers: number;
  passengers: number;
}

export interface TrendPoint {
  label: string;
  published: number;
  completed: number;
}

export interface AlertItem {
  id: string;
  type: "kyc" | "support" | "safety" | "payment" | "subscription";
  message: string;
  severity: "low" | "medium" | "high";
  timestamp: string;
}

export interface RouteInsight {
  id: string;
  route: string;
  total: number;
  live: number;
  completed: number;
  expired: number;
}

export interface DriverHighlight {
  id: string;
  name: string;
  score: number;
  completed: number;
}

export type TripLifecycleStatus =
  | "upcoming"
  | "ongoing"
  | "completed"
  | "cancelled"
  | "expired";

export interface TripLifecycleBucket {
  key: TripLifecycleStatus;
  label: string;
  count: number;
  helper: string;
}

export type PaymentMethod = "mobile_money" | "card";
export type SubscriptionPaymentMethod = PaymentMethod | "points";
export type PaymentStatus =
  | "pending"
  | "initiated"
  | "succeeded"
  | "failed"
  | "cancelled";

export type TripPaymentMode = "electronic" | "cash" | "points";

export interface PaymentTransaction {
  id: string;
  userId: string | null;
  purpose: string;
  relatedEntityType: string | null;
  relatedEntityId: string | null;
  provider: "flexpay" | "pawapay";
  method: PaymentMethod;
  status: PaymentStatus;
  reference: string;
  orderNumber: string | null;
  providerReference: string | null;
  providerStatusCode: string | null;
  providerMessage: string | null;
  amount: number;
  currency: string;
  description: string | null;
  phone: string | null;
  paymentUrl: string | null;
  callbackUrl: string | null;
  paidAt: string | null;
  createdAt: string;
  updatedAt: string;
}

export type SubscriptionStatus =
  | "pending"
  | "active"
  | "expired"
  | "cancelled"
  | "payment_failed";

export type SubscriptionPlanCode = "pro" | "monthly" | "yearly";

export type AdministrativeDocumentType =
  | "driver_license"
  | "vehicle_registration"
  | "vehicle_insurance"
  | "technical_inspection"
  | "road_tax"
  | "operating_permit"
  | "other";

export type DocumentFundingRequestStatus =
  | "pending"
  | "approved"
  | "rejected"
  | "funded"
  | "cancelled";

export interface PaymentOverview {
  supportedMethods: SubscriptionPaymentMethod[];
  supportedCurrencies: string[];
  pendingFundingRequests: number;
  approvedFundingRequests: number;
  fundedRequests: number;
  rejectedRequests: number;
  totalRequestedAmount: number;
  pendingAmount: number;
}

export interface SubscriptionOffering {
  plan: SubscriptionPlanCode;
  amount: number;
  currency: string;
  premiumBadgeEnabled: boolean;
  featuredTripsEnabled: boolean;
  documentFundingEnabled: boolean;
  documentFundingLimit: number | null;
  documentFundingCurrency: string;
  paymentMethods: SubscriptionPaymentMethod[];
  pointsAmount?: number;
  pointsCurrency?: string;
  tokensAmount?: number;
  tokensCurrency?: string;
  subscriptionRewardTokens?: number;
  eligibleDocumentTypes: AdministrativeDocumentType[];
}

export interface SubscriptionRecord {
  id: string;
  userId: string;
  user?: User | null;
  plan: SubscriptionPlanCode;
  status: SubscriptionStatus;
  startDate: string;
  endDate: string;
  amount: number;
  currency: string;
  premiumBadgeEnabled: boolean;
  featuredTripsEnabled: boolean;
  documentFundingEnabled: boolean;
  documentFundingLimit: number | null;
  documentFundingCurrency: string;
  paymentReference?: string | null;
  paymentTransactionId?: string | null;
  isTrial: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface DocumentFundingRequest {
  id: string;
  driverId: string;
  driver: User | SanitizedUser | null;
  subscriptionId: string | null;
  subscription: SubscriptionRecord | null;
  documentType: AdministrativeDocumentType;
  documentName?: string | null;
  amountRequested?: number | null;
  currency: string;
  description?: string | null;
  status: DocumentFundingRequestStatus;
  adminNote?: string | null;
  reviewedAt?: string | null;
  reviewedByAdminId?: string | null;
  createdAt: string;
  updatedAt: string;
}

// Nest backend enums
export type UserRole = "driver" | "passenger" | "admin" | "super_admin" | "marketer" | "marketing_manager";
export type UserStatus = "active" | "inactive" | "suspended" | "pending_kyc";
export type KycStatus = "pending" | "approved" | "rejected";

/** Activité déclarée par le conducteur, sans valeur de certification ni effet sur le dispatch. */
export type DriverCategory = "private" | "transport" | "intercity";

export const DRIVER_CATEGORY_LABEL: Record<DriverCategory, string> = {
  intercity: "Transport interurbain",
  private: "Particulier",
  transport: "Transport rémunéré",
};

// User entity from Nest
export interface User {
  id: string;
  email?: string | null;
  phone: string;
  firstName: string;
  lastName: string;
  gender?: string | null;
  profilePicture?: string | null;
  hasPublishedTrip?: boolean;
  role: UserRole;
  status: UserStatus;
  isEmailVerified: boolean;
  isPhoneVerified: boolean;
  passwordChangeRequired?: boolean;
  isActive: boolean;
  isDriver: boolean;
  /** null : ancien compte, activité non déclarée. */
  driverCategory?: DriverCategory | null;
  driverOnboardingRequestedAt?: string | null;
  driverActivatedAt?: string | null;
  hasApprovedKyc?: boolean;
  hasActiveVehicle?: boolean;
  activeVehicleType?: string | null;
  isQualifiedDriver?: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

// KYC Document entity from Nest
export interface KycDocument {
  id: string;
  userId: string;
  user: User;
  cniFrontUrl?: string | null;
  cniFrontUrls?: string[] | null;
  cniBackUrl?: string | null;
  selfieUrl?: string | null;
  status: KycStatus;
  provider?: "legacy" | "didit" | "aws";
  rejectionReason?: string | null;
  reviewedBy?: string;
  reviewedAt?: string;
  diditSessionId?: string | null;
  diditSessionNumber?: number | null;
  diditWorkflowId?: string | null;
  diditVendorData?: string | null;
  diditSessionStatus?: string | null;
  diditLastSyncedAt?: string | null;
  providerMetadata?: Record<string, unknown> | null;
  createdAt: string;
  updatedAt: string;
}

export interface DashboardResponse {
  greeting: string;
  dateRange: string;
  metrics: MetricCard[];
  tripTrends: TrendPoint[];
  tripLifecycle: TripLifecycleBucket[];
  subscriptionPlans: SubscriptionOffering[];
  paymentOverview: PaymentOverview;
  alerts: AlertItem[];
  popularRoutes: RouteInsight[];
  topDrivers: DriverHighlight[];
  recentFundingRequests: DocumentFundingRequest[];
  kycQueueShortlist: KycDocument[];
  /** Compteurs serveur; null = compteur indisponible, a ne jamais lire comme zero. */
  queues: {
    pendingKyc: number | null;
    pendingReports: number | null;
    openSupportTickets: number | null;
  };
  /** Les courbes et classements sont calcules sur un echantillon des trajets. */
  tripSample: { loaded: number; total: number | null };
}

// Admin user profile with stats
export interface AdminProfile {
  user: User;
  stats: {
    vehicles: number;
    tripsAsDriver: number;
    bookingsAsPassenger: number;
    bookingsAsDriver: number;
    messagesSent: number;
  };
}

export interface AdminAccount {
  id: string;
  phone: string;
  email?: string | null;
  firstName: string;
  lastName: string;
  role: UserRole;
  status: UserStatus;
  isActive: boolean;
  isPhoneVerified: boolean;
  passwordChangeRequired: boolean;
  lastLoginAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface AdminAccountsResponse {
  accounts: AdminAccount[];
  total: number;
  page: number;
  limit: number;
}

// Trip types from Nest backend
export type TripStatus = "upcoming" | "ongoing" | "completed" | "cancelled" | "expired";
export type Coordinates = [number, number] | null;

export interface SanitizedUser {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  profilePicture: string | null;
  role: UserRole;
  status: UserStatus;
  isDriver: boolean;
}

export interface Trip {
  tripRequestId?: string | null;
  id: string;
  driverId: string;
  driver: SanitizedUser | null;
  vehicleId?: string | null;
  departureLocation: string;
  departureCoordinates: Coordinates;
  arrivalLocation: string;
  arrivalCoordinates: Coordinates;
  departureDate: string;
  totalSeats?: number | null;
  availableSeats: number;
  pricePerSeat: number;
  isFree?: boolean;
  description?: string;
  status: TripStatus;
  startedAt?: string | null;
  completedAt?: string | null;
  currentLocation?: Coordinates;
  lastLocationUpdateAt?: string | null;
  isPrivate?: boolean;
  createdAt: string;
  updatedAt: string;
  bookings?: Booking[];
}

// Booking types from Nest backend
export type BookingStatus =
  | "pending"
  | "accepted"
  | "rejected"
  | "cancelled"
  | "no_show"
  | "boarding_uncertain"
  | "completed"
  | "expired";

export type BookingPaymentStatus =
  | "not_required"
  | "pending"
  | "initiated"
  | "succeeded"
  | "failed"
  | "cancelled";

export interface Booking {
  id: string;
  tripId: string;
  trip?: Trip;
  passengerId: string;
  passenger: User | null;
  numberOfSeats: number;
  status: BookingStatus;
  pickedUp?: boolean;
  pickedUpAt?: string | null;
  pickedUpConfirmedAt?: string | null;
  pickedUpConfirmedByPassenger?: boolean;
  droppedOff?: boolean;
  droppedOffAt?: string | null;
  droppedOffConfirmedAt?: string | null;
  droppedOffConfirmedByPassenger?: boolean;
  paymentStatus?: BookingPaymentStatus;
  paymentAmount?: number | null;
  paymentCurrency?: string;
  paymentMode?: TripPaymentMode;
  paymentReference?: string | null;
  paymentTransactionId?: string | null;
  paymentTransaction?: PaymentTransaction | null;
  paidAt?: string | null;
  rejectionReason?: string | null;
  acceptedAt?: string | null;
  cancelledAt?: string | null;
  createdAt: string;
  updatedAt: string;
}

export type TripRequestStatus =
  | "pending"
  | "offers_received"
  | "driver_selected"
  | "cancelled"
  | "expired";

export type DriverOfferStatus = "pending" | "accepted" | "rejected" | "cancelled";

export interface DriverOffer {
  id: string;
  driver: SanitizedUser;
  vehicle: Vehicle | null;
  proposedDepartureDate: string;
  pricePerSeat: number;
  availableSeats: number;
  message: string | null;
  departureReference: string | null;
  departureCoordinates: Coordinates;
  arrivalReference: string | null;
  arrivalCoordinates: Coordinates;
  status: DriverOfferStatus;
  createdAt: string;
}

export interface TripRequest {
  selectedDriverId?: string | null;
  id: string;
  passenger: SanitizedUser;
  departureLocation: string;
  departureReference: string | null;
  arrivalLocation: string;
  arrivalReference: string | null;
  departureCoordinates: Coordinates;
  arrivalCoordinates: Coordinates;
  departureDateMin: string;
  departureDateMax: string;
  numberOfSeats: number;
  maxPricePerSeat: number | null;
  paymentMode: TripPaymentMode;
  description: string | null;
  status: TripRequestStatus;
  selectedDriver: SanitizedUser | null;
  selectedVehicle: Vehicle | null;
  selectedPricePerSeat: number | null;
  selectedAt: string | null;
  tripId: string | null;
  driverOffers: DriverOffer[];
  createdAt: string;
  updatedAt: string;
}

export interface AdminUserDetailsResponse {
  user: User;
  trips: Trip[];
  bookingsAsPassenger: Booking[];
  bookingsAsDriver: Booking[];
  payments: PaymentTransaction[];
  tripRequests: TripRequest[];
  kycDocuments?: KycDocument[];
  stats: {
    trips: number;
    bookingsAsPassenger: number;
    bookingsAsDriver: number;
    payments: number;
    tripRequests: number;
    succeededPaymentsAmount: number;
  };
}

// Vehicle types from Nest backend
export interface Vehicle {
  id: string;
  ownerId: string;
  brand: string;
  model: string;
  color: string;
  licensePlate: string;
  photoUrl?: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

// Paginated response from Nest
export interface PaginatedUsersResponse {
  users: User[];
  total: number;
}

export interface PaginatedTripsResponse {
  trips: Trip[];
  total: number;
}

export interface PaginatedTripRequestsResponse {
  tripRequests: TripRequest[];
  total: number;
  page: number;
  limit: number;
}
