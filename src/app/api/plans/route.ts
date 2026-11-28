import { ok } from "@/lib/api";

export async function GET() {
  return ok({
    plans: [
      {
        id: "TRIAL",
        name: "Teste gratuito",
        price: 0,
        period: "3 dias",
        products: 2,
        tagline: "Começa a vender hoje, sem pagar nada.",
        features: [
          "2 produtos digitais",
          "Checkout por referência (PayPay e Unitel Money)",
          "Notificações de encomendas em tempo real",
          "Confirmação manual de pagamentos",
          "Relatório básico de vendas",
        ],
      },
      {
        id: "STARTER",
        name: "Starter",
        price: 5000,
        period: "30 dias",
        products: 3,
        tagline: "Para quem está a arrancar com negócios digitais.",
        features: [
          "3 produtos digitais",
          "Order bumps para aumentar o ticket médio",
          "Webhooks e integrações automáticas",
          "UTMify e Meta Pixel no checkout",
          "Rastreamento de PageView, Checkout e Purchase",
          "Suporte por email",
        ],
      },
      {
        id: "PRO",
        name: "Pro",
        price: 12000,
        period: "30 dias",
        products: 15,
        tagline: "Escala as tuas vendas com automação e IA.",
        features: [
          "15 produtos digitais",
          "Área de membros para cursos e mentorias",
          "Análise IA de comprovativos de pagamento",
          "Agente RIVO (IA) para estratégia e preços",
          "Relatórios avançados de receita e UTMs",
          "Gestão de clientes e histórico de compras",
          "Suporte prioritário",
        ],
      },
      {
        id: "BUSINESS",
        name: "Business",
        price: 25000,
        period: "30 dias",
        products: "Ilimitado",
        tagline: "Para produtores e agências que vendem em volume.",
        features: [
          "Produtos ilimitados",
          "Todas as funcionalidades do plano Pro",
          "Análise IA ilimitada de comprovativos",
          "Webhooks ilimitados para automatizar operações",
          "Onboarding dedicado",
          "Suporte prioritário via WhatsApp",
        ],
      },
    ],
  });
}