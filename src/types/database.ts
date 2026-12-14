export type UserRole = "member" | "admin";
export type UserStatus = "active" | "blocked";
export type BillingInterval = "one_time" | "month" | "quarter" | "semester" | "year";
export type VideoProvider = "youtube" | "vimeo" | "panda" | "bunny" | "embed";
export type PaymentMethod = "pix" | "credit_card" | "subscription";
export type GatewayMethod = "pix" | "credit_card";
export type PaymentStatus = "pending" | "approved" | "rejected" | "refunded" | "cancelled";
export type SubscriptionStatus = "pending" | "active" | "past_due" | "cancelled";
export type RefundStatus = "pending" | "approved" | "rejected";
export type ProfileChangeField = "email" | "full_name" | "cpf" | "other";
export type ProfileChangeStatus = "pending" | "approved" | "rejected";
export type ReminderStage = "D-1" | "D0" | "D+1" | "D+3" | "D+7";

export interface Profile {
  id: string;
  email: string;
  full_name: string;
  phone: string | null;
  cpf: string | null;
  role: UserRole;
  status: UserStatus;
  avatar_url: string | null;
  created_at: string;
}

export interface Plan {
  id: string;
  slug: string;
  name: string;
  badge: string | null;
  description: string;
  billing_interval: BillingInterval;
  price_cents: number;
  original_price_cents: number | null;
  features: string[];
  is_featured: boolean;
  is_active: boolean;
  image_url: string | null;
  accepted_methods: PaymentMethod[];
  mp_preapproval_plan_id: string | null;
  sort_order: number;
}

export interface Course {
  id: string;
  slug: string;
  title: string;
  subtitle: string;
  description: string;
  category: string;
  level: string;
  thumbnail_url: string | null;
  price_cents: number;
  original_price_cents: number | null;
  included_in_subscription: boolean;
  is_published: boolean;
  sort_order: number;
}

export interface Module {
  id: string;
  course_id: string;
  title: string;
  description: string;
  sort_order: number;
}

export interface LessonMaterial {
  id: string;
  lesson_id: string;
  title: string;
  file_url: string;
  file_type: string;
}

export interface Lesson {
  id: string;
  module_id: string;
  course_id: string;
  title: string;
  description: string;
  video_provider: VideoProvider;
  video_url: string;
  duration_minutes: number;
  is_free_preview: boolean;
  sort_order: number;
  materials?: LessonMaterial[];
}

export interface ModuleWithLessons extends Module {
  lessons: Lesson[];
}

export interface CourseWithCurriculum extends Course {
  modules: ModuleWithLessons[];
}

export interface Coupon {
  id: string;
  code: string;
  discount_percent: number | null;
  discount_cents: number | null;
  max_uses: number | null;
  used_count: number;
  expires_at: string | null;
  applicable_plan_ids?: string[] | null;
  is_active: boolean;
}

export interface Subscription {
  id: string;
  user_id: string;
  plan_id: string;
  status: SubscriptionStatus;
  mp_preapproval_id: string | null;
  current_period_start: string | null;
  current_period_end: string | null;
  cancel_at_period_end: boolean;
  created_at: string;
  plan?: Plan;
  profile?: Profile;
}

export interface Enrollment {
  id: string;
  user_id: string;
  course_id: string;
  source: "purchase" | "subscription" | "manual";
  status: "active" | "revoked";
  expires_at: string | null;
  created_at: string;
  course?: Course;
  profile?: Profile;
}

export interface Payment {
  id: string;
  user_id: string | null;
  customer_name: string;
  customer_email: string;
  customer_phone: string | null;
  customer_cpf: string | null;
  item_type: "plan" | "course" | "custom";
  plan_id: string | null;
  course_id: string | null;
  custom_product_name?: string | null;
  coupon_code: string | null;
  amount_cents: number;
  discount_cents: number;
  method: PaymentMethod;
  status: PaymentStatus;
  mp_payment_id: string | null;
  mp_preference_id: string | null;
  mp_preapproval_id: string | null;
  pix_qr_code: string | null;
  pix_qr_code_base64: string | null;
  payment_link_id?: string | null;
  paid_at: string | null;
  expires_at?: string | null;
  cancelled_at?: string | null;
  cancellation_reason?: string | null;
  gateway_status?: string | null;
  gateway_status_detail?: string | null;
  created_at: string;
}

export interface LessonProgress {
  id: string;
  user_id: string;
  lesson_id: string;
  course_id: string;
  completed: boolean;
  completed_at: string | null;
}

export interface SiteSettings {
  id: number;
  brand_name: string;
  tagline: string;
  instructor_name: string;
  experience_badge: string;
  support_email?: string;
  support_whatsapp: string;
  instagram_handle: string;
  workshop_address: string;
  presentation_video_url?: string | null;
  mp_enabled?: boolean;
  mp_api_active?: boolean;
  mp_sandbox_mode?: boolean;
  mp_accepted_methods?: GatewayMethod[];
  mp_installments_enabled?: boolean;
  mp_max_installments?: number;
  mp_interest_free_installments?: number;
  mp_public_key?: string | null;
  mp_client_id?: string | null;
  mp_user_id?: string | null;
  mp_account_name?: string | null;
  mp_account_email?: string | null;
  mp_connected_at?: string | null;
  mp_token_expires_at?: string | null;
}

export interface GatewayPublicConfig {
  mp_enabled: boolean;
  mp_api_active: boolean;
  mp_sandbox_mode: boolean;
  mp_accepted_methods: GatewayMethod[];
  mp_installments_enabled: boolean;
  mp_max_installments: number;
  mp_interest_free_installments: number;
  mp_public_key: string;
}

export interface GatewaySecretStatus {
  hasAccessToken: boolean;
  accessTokenLast4: string | null;
  hasRefreshToken: boolean;
  hasClientSecret: boolean;
  hasWebhookSecret: boolean;
  envAccessTokenActive: boolean;
  envClientIdActive: boolean;
  envClientSecretActive: boolean;
  envWebhookSecretActive: boolean;
  envPublicKeyActive: boolean;
  serviceRoleActive: boolean;
}

export interface MemberBroadcast {
  id: string;
  title: string;
  content: string;
  resource_url: string | null;
  target_type: "all" | "plan" | "course";
  target_plan_id: string | null;
  target_course_id: string | null;
  is_active: boolean;
  created_at: string;
}

export interface RefundRequest {
  id: string;
  user_id: string | null;
  payment_id: string | null;
  customer_name: string;
  customer_email: string;
  amount_cents: number;
  purchase_date: string;
  days_since_purchase: number;
  reason: string;
  status: RefundStatus;
  admin_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
}

export interface PaymentReminder {
  id: string;
  subscription_id: string | null;
  user_id: string | null;
  stage: ReminderStage;
  due_date_ref: string;
  push_sent: boolean;
  email_sent: boolean;
  created_at: string;
}

export interface SocialLink {
  id: string;
  title: string;
  subtitle: string | null;
  url: string;
  icon_url: string | null;
  is_featured: boolean;
  is_active: boolean;
  sort_order: number;
  created_at: string;
}

export interface PaymentLink {
  id: string;
  slug: string;
  title: string;
  description: string;
  item_type: "plan" | "course" | "custom";
  plan_id: string | null;
  course_id: string | null;
  custom_product_name?: string | null;
  amount_cents: number;
  accepted_methods: PaymentMethod[];
  is_active: boolean;
  created_at: string;
  updated_at?: string;
}

export interface ProfileChangeRequest {
  id: string;
  user_id: string;
  customer_name: string;
  current_email: string;
  field_name: ProfileChangeField;
  requested_value: string;
  reason: string;
  status: ProfileChangeStatus;
  admin_notes: string | null;
  reviewed_at: string | null;
  created_at: string;
}
