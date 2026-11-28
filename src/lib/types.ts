// ============ RIVO — Tipos compartilhados frontend/backend ============

export interface SessionUser {
  id: string;
  name: string;
  email: string;
  role: string; // ADMIN | PRODUCER
  plan: string; // TRIAL | STARTER | PRO | BUSINESS
  phone?: string | null;
}

export interface Product {
  id: string;
  ownerId: string;
  name: string;
  description: string;
  type: string; // EBOOK | COURSE | MENTORIA | SOFTWARE | OUTRO
  price: number;
  slug: string;
  image: string | null;
  fileUrl: string | null;
  deliveryNote: string | null;
  status: string; // ACTIVE | PAUSED
  checkoutColor: string;
  headline: string | null;
  checkoutConfig?: string | null; // JSON de personalização do checkout
  pixelId: string | null;
  utmifyEnabled: boolean;
  accessType: string; // DOWNLOAD | MEMBERS
  createdAt: string;
  updatedAt: string;
  bumps?: OrderBump[];
  modules?: CourseModule[];
}

// ============ Personalização 100% do checkout ============

export interface CheckoutCustomField {
  id: string;
  label: string;
  placeholder: string;
  type: "text" | "number" | "email" | "textarea" | "select";
  required: boolean;
  options?: string; // separadas por vírgula (para select)
}

export interface CheckoutConfig {
  colors: {
    bg: string; // fundo da página
    card: string; // cartão principal
    text: string; // texto principal
    accent: string; // preço e destaques
    button: string; // fundo do botão
    buttonText: string; // texto do botão
  };
  texts: {
    headline: string;
    subheadline: string;
    buttonText: string;
    footer: string;
    countdownText: string;
  };
  images: {
    logo: string;
    cover: string;
    banner: string; // faixa promocional abaixo da capa
  };
  countdown: {
    enabled: boolean;
    minutes: number;
  };
  fields: {
    phone: boolean; // pedir telefone
    notes: boolean; // campo de notas ao produtor
  };
  customFields: CheckoutCustomField[];
}

export const DEFAULT_CHECKOUT_CONFIG: CheckoutConfig = {
  colors: {
    bg: "#07080a",
    card: "#0d0e12",
    text: "#ffffff",
    accent: "#ff6b4a",
    button: "#ff6b4a",
    buttonText: "#1c0a05",
  },
  texts: {
    headline: "",
    subheadline: "",
    buttonText: "Pagar agora",
    footer: "Pagamento seguro processado pela RIVO.",
    countdownText: "A oferta expira em",
  },
  images: {
    logo: "",
    cover: "",
    banner: "",
  },
  countdown: {
    enabled: false,
    minutes: 30,
  },
  fields: {
    phone: true,
    notes: false,
  },
  customFields: [],
};

export function parseCheckoutConfig(raw?: string | null): CheckoutConfig {
  if (!raw) return { ...DEFAULT_CHECKOUT_CONFIG };
  try {
    const parsed = JSON.parse(raw) as Partial<CheckoutConfig>;
    return {
      colors: { ...DEFAULT_CHECKOUT_CONFIG.colors, ...(parsed.colors ?? {}) },
      texts: { ...DEFAULT_CHECKOUT_CONFIG.texts, ...(parsed.texts ?? {}) },
      images: { ...DEFAULT_CHECKOUT_CONFIG.images, ...(parsed.images ?? {}) },
      countdown: { ...DEFAULT_CHECKOUT_CONFIG.countdown, ...(parsed.countdown ?? {}) },
      fields: { ...DEFAULT_CHECKOUT_CONFIG.fields, ...(parsed.fields ?? {}) },
      customFields: Array.isArray(parsed.customFields) ? parsed.customFields : [],
    };
  } catch {
    return { ...DEFAULT_CHECKOUT_CONFIG };
  }
}

export interface OrderBump {
  id: string;
  productId: string;
  kind: string; // BUMP | UPSELL | DOWNSELL
  title: string;
  description: string;
  price: number;
  active: boolean;
  createdAt: string;
}

export interface CourseModule {
  id: string;
  productId: string;
  title: string;
  order: number;
  lessons: Lesson[];
}

export interface Lesson {
  id: string;
  moduleId: string;
  title: string;
  content: string;
  type: string; // VIDEO | TEXT | PDF
  order: number;
}

export interface Customer {
  id: string;
  ownerId: string;
  name: string;
  email: string;
  phone: string;
  createdAt: string;
  orders?: Order[];
}

export interface Order {
  id: string;
  orderNumber: string;
  productId: string;
  product?: Product;
  customerId: string;
  customer?: Customer;
  ownerId: string;
  amount: number;
  bumpId?: string | null;
  bumpAmount: number;
  total: number;
  status: string; // AWAITING_PAYMENT | IN_REVIEW | PAID | REJECTED
  paymentMethod: string; // PAYPAY | EKWANZA
  reference: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  proofImage: string | null;
  aiAnalysis: string | null;
  aiConfidence: number | null;
  createdAt: string;
  paidAt: string | null;
}

export interface PaymentMethod {
  id: string;
  userId: string;
  type: string; // PAYPAY | EKWANZA | UNITEL
  accountName: string;
  accountNumber: string; // número da conta do produtor (entidade apresentada ao cliente)
  instructions: string | null;
  active: boolean;
  createdAt: string;
}

export interface Webhook {
  id: string;
  userId: string;
  url: string;
  events: string;
  secret: string;
  active: boolean;
  createdAt: string;
  logs?: WebhookLog[];
}

export interface WebhookLog {
  id: string;
  webhookId: string;
  event: string;
  payload: string;
  status: number | null;
  createdAt: string;
}

export interface Notification {
  id: string;
  userId: string;
  title: string;
  message: string;
  type: string; // INFO | ORDER | SALE | SYSTEM
  read: boolean;
  createdAt: string;
}

export interface AuditLog {
  id: string;
  actorId: string;
  actor?: { id: string; name: string; email: string };
  action: string;
  target?: string | null;
  meta?: string | null;
  createdAt: string;
}

export interface SellerStats {
  totalRevenue: number;
  paidOrders: number;
  pendingOrders: number;
  reviewOrders: number;
  totalOrders: number;
  products: number;
  customers: number;
  revenueByDay: { day: string; total: number }[];
}

export interface PlanInfo {
  id: string; // TRIAL | STARTER | PRO | BUSINESS
  name: string;
  price: number;
  period: string;
  products: number;
  features: string[];
  tagline: string;
}

export interface AdminStats {
  sellers: number;
  orders: number;
  paidOrders: number;
  revenue: number;
  products: number;
  recentSellers: {
    id: string;
    name: string;
    email: string;
    plan: string;
    createdAt: string;
    orders: number;
  }[];
}

// ============ Checkout público ============
export interface CheckoutData {
  product: Product;
  bumps: OrderBump[];
  paymentMethods: {
    type: string;
    accountName: string;
    accountNumber: string;
    instructions: string | null;
  }[];
}

export interface CheckoutOrderCreated {
  orderNumber: string;
  reference: string;
  entity?: string; // código da entidade (ex.: 10116, 00930)
  entityName?: string; // nome da entidade apresentado acima da referência
  total: number;
  amount: number;
  bumpAmount: number;
  paymentMethod: string;
  instructions: string;
}
