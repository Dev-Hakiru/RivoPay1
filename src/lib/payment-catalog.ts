// ============ RIVO — Catálogo de métodos de pagamento ============
// Ficheiro partilhado (sem "use client") para poder ser usado no frontend e no backend.
// Todos os métodos já vêm pré configurados: o produtor apenas coloca o seu número
// (que passa a ser a referência de pagamento) e o cliente recebe a entidade + referência.
//
// Entidades oficiais (fixas, associadas a cada carteira):
//   PayPay       → 10116
//   Unitel Money → 00930

import { Smartphone, Wallet } from "lucide-react";
import type { LucideIcon } from "lucide-react";

export interface PaymentCatalogItem {
  type: string;
  label: string;
  group: string; // "Carteira móvel"
  entity: string; // código fixo da entidade mostrado no checkout
  entityName: string; // nome da entidade apresentado acima da referência
  placeholder: string;
  fieldLabel: string; // etiqueta do campo de referência
  defaultInstructions: string;
  icon: LucideIcon;
}

export const PAYMENT_METHOD_CATALOG: PaymentCatalogItem[] = [
  {
    type: "PAYPAY",
    label: "PayPay",
    group: "Carteira móvel",
    entity: "10116",
    entityName: "PayPay",
    placeholder: "9XX XXX XXX",
    fieldLabel: "Número da conta PayPay",
    defaultInstructions:
      "Abre a app PayPay, escolhe «Pagar com Referência», insere a entidade 10116, a referência e o valor, e confirma.",
    icon: Wallet,
  },
  {
    type: "UNITEL",
    label: "Unitel Money",
    group: "Carteira móvel",
    entity: "00930",
    entityName: "Unitel Money",
    placeholder: "9XX XXX XXX",
    fieldLabel: "Número Unitel Money",
    defaultInstructions:
      "Abre a app Unitel Money, escolhe «Pagar por Referência», insere a entidade 00930, a referência e o valor, e confirma.",
    icon: Smartphone,
  },
];

export const PAYMENT_METHOD_TYPES = PAYMENT_METHOD_CATALOG.map((m) => m.type);

export const PAYMENT_METHOD_LABEL: Record<string, string> = Object.fromEntries(
  PAYMENT_METHOD_CATALOG.map((m) => [m.type, m.label])
);

export const PAYMENT_METHOD_ICONS: Record<string, LucideIcon> = Object.fromEntries(
  PAYMENT_METHOD_CATALOG.map((m) => [m.type, m.icon])
);

// Nome da entidade por tipo de método (mostrado acima da referência no checkout)
export const PAYMENT_METHOD_ENTITY_NAME: Record<string, string> = Object.fromEntries(
  PAYMENT_METHOD_CATALOG.map((m) => [m.type, m.entityName])
);

// Mapa de entidades fixas por tipo de método (usado no backend ao criar a encomenda)
export const PAYMENT_METHOD_ENTITY: Record<string, string> = Object.fromEntries(
  PAYMENT_METHOD_CATALOG.filter((m) => m.entity).map((m) => [m.type, m.entity])
);

export function paymentLabel(type: string): string {
  return PAYMENT_METHOD_LABEL[type] ?? type;
}

export function paymentEntity(type: string): string {
  return PAYMENT_METHOD_ENTITY[type] ?? "";
}

export function paymentEntityName(type: string): string {
  return PAYMENT_METHOD_ENTITY_NAME[type] ?? "";
}
