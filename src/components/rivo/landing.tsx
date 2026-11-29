'use client'

import { ArrowRight, Bot, Check, Code, FileDown, Layers, MousePointerClick, Radar, Wallet, Zap } from 'lucide-react'
import { Logo, ShinyCta, LandingFooter, RivoBackground } from '@/components/rivo/chrome'
import { PLANS, kz } from '@/lib/rivo'
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion'

const STEPS = [
  {
    n: '01',
    title: 'Cria a tua conta',
    body: 'Comeca o teste gratuito de 3 dias. Sem cartao, sem comissao por venda.',
  },
  {
    n: '02',
    title: 'Adiciona o produto',
    body: 'Adiciona o teu ebook, curso, mentoria ou qualquer produto digital. Define o preco e prepara a tua oferta.',
  },
  {
    n: '03',
    title: 'Partilha o checkout',
    body: 'Cria paginas de pagamento modernas, rapidas e optimizadas para telemovel. Partilha o link com os teus clientes.',
  },
  {
    n: '04',
    title: 'Confirma e entrega',
    body: 'O comprador paga por referencia ou Multicaixa Express e envia o comprovativo. Aprova e o produto e entregue automaticamente.',
  },
]

const FEATURES = [
  {
    icon: Wallet,
    title: 'Pagamentos por referencia',
    body: 'Prepara pagamentos por referencia atraves de PayPay e E-Kwanza, com instrucoes claras no checkout. Ou Multicaixa Express.',
    span: 'lg:col-span-2 lg:row-span-2',
    featured: true,
  },
  {
    icon: MousePointerClick,
    title: 'Checkout profissional',
    body: 'Paginas de pagamento modernas com banner, order bumps e oferta de saida validada no servidor.',
    span: 'lg:col-span-2',
  },
  {
    icon: Layers,
    title: 'Order Bump, Upsell e Downsell',
    body: 'Adiciona ofertas complementares ao checkout e aumenta o valor das tuas encomendas.',
    span: '',
  },
  {
    icon: Radar,
    title: 'Tracking UTM + Pixel',
    body: 'Atribui vendas as campanhas, anuncios e origens de trafego atraves dos parametros UTM e Meta Pixel.',
    span: '',
  },
  {
    icon: FileDown,
    title: 'Entrega de produtos',
    body: 'Organiza a entrega dos teus ebooks, cursos e outros produtos digitais apos a confirmacao do pagamento.',
    span: 'lg:col-span-2',
  },
]

const FAQ_ITEMS = [
  {
    q: 'Como funcionam os pagamentos por referencia?',
    a: 'O comprador escolhe PayPay ou E-Kwanza, recebe uma entidade e uma referencia de 9 digitos, paga no ATM ou app e envia o comprovativo. Tu confirmas o pagamento e o produto e entregue.',
  },
  {
    q: 'A RIVO cobra comissao sobre as minhas vendas?',
    a: 'Nao. O teu crescimento nao significa pagar uma percentagem de cada venda. Pagas apenas uma mensalidade fixa do plano escolhido.',
  },
  {
    q: 'Como recebo o dinheiro das vendas?',
    a: 'Usas os dados da tua propria conta PayPay / E-Kwanza. Os pagamentos vao directamente para a tua conta, e os comprovativos devem ser conferidos antes de confirmares cada pedido.',
  },
  {
    q: 'Como funciona o teste gratuito?',
    a: 'Ao criares conta activas automaticamente 3 dias para experimentar a plataforma completa. Depois escolhes o plano que acompanha o teu negocio.',
  },
  {
    q: 'O que acontece quando o cliente tenta sair do checkout?',
    a: 'Podes apresentar uma oferta de saida com 50% de desconto. O desconto e validado pelo servidor e aplica-se apenas ao produto; os order bumps mantem o preco normal.',
  },
]

export function Landing({
  onGetStarted,
  onLogin,
}: {
  onGetStarted: () => void
  onLogin: () => void
}) {
  return (
    <div className="min-h-screen flex flex-col relative z-10">
      <RivoBackground />
      {/* Navbar */}
      <header className="sticky top-0 z-50 pt-4 px-4 bg-gradient-to-b from-black/80 to-transparent">
        <nav className="max-w-5xl mx-auto flex items-center justify-between bg-black/60 backdrop-blur-xl border border-white/10 rounded-full px-5 sm:px-6 py-2.5 shadow-2xl">
          <Logo />
          <div className="hidden md:flex items-center gap-7">
            <a href="#passos" className="text-sm font-medium text-zinc-400 hover:text-white transition-colors">Como funciona</a>
            <a href="#features" className="text-sm font-medium text-zinc-400 hover:text-white transition-colors">Features</a>
            <a href="#precos" className="text-sm font-medium text-zinc-400 hover:text-white transition-colors">Precos</a>
            <a href="#faq" className="text-sm font-medium text-zinc-400 hover:text-white transition-colors">FAQ</a>
          </div>
          <div className="flex items-center gap-3">
            <button
              onClick={onLogin}
              className="hidden sm:block text-sm font-medium text-zinc-300 hover:text-white transition-colors"
            >
              Entrar
            </button>
            <button
              onClick={onGetStarted}
              className="group relative inline-flex items-center justify-center overflow-hidden rounded-full bg-white/5 px-5 py-2 transition-transform active:scale-95"
            >
              <span className="absolute inset-0 border border-white/10 rounded-full" />
              <span className="absolute inset-[-100%] animate-[spin_3s_linear_infinite] bg-[conic-gradient(from_90deg_at_50%_50%,transparent_0%,transparent_75%,#ef233c_100%)] opacity-0 group-hover:opacity-100 transition-opacity" />
              <span className="absolute inset-[1px] rounded-full bg-black" />
              <span className="relative z-10 flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-white font-manrope">
                Comecar agora
                <ArrowRight className="w-3 h-3 group-hover:translate-x-0.5 transition-transform" />
              </span>
            </button>
          </div>
        </nav>
      </header>

      {/* Hero */}
      <section className="flex flex-col items-center justify-center pt-20 sm:pt-28 pb-16 px-6">
        <div className="text-center max-w-5xl mx-auto">
          <div
            className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-white/5 border border-white/10 backdrop-blur-md mb-8 animate-fade-up"
            style={{ animationDelay: '0.05s' }}
          >
            <span className="relative flex h-2 w-2">
              <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-red-400 opacity-75" />
              <span className="relative inline-flex rounded-full h-2 w-2 bg-[#ef233c]" />
            </span>
            <span className="text-xs font-medium text-red-100/90 tracking-wide font-manrope">
              A tua plataforma para vender produtos digitais em Angola
            </span>
            <ArrowRight className="w-3 h-3 text-[#ef233c]" />
          </div>

          <h1
            className="text-5xl sm:text-6xl md:text-8xl font-semibold tracking-tighter font-manrope leading-[1.05] mb-8 animate-fade-up"
            style={{ animationDelay: '0.15s' }}
          >
            <span className="block text-transparent bg-clip-text bg-gradient-to-b from-white via-white to-white/40">
              Vende mais.
            </span>
            <span className="block text-transparent bg-clip-text bg-gradient-to-b from-white via-white to-white/40">
              Gere tudo num{' '}
              <span className="text-[#ef233c] relative inline-block">
                so lugar
                <svg
                  className="absolute w-full h-3 -bottom-2 left-0 text-[#ef233c] opacity-60"
                  viewBox="0 0 100 10"
                  preserveAspectRatio="none"
                >
                  <path d="M0 5 Q 50 10 100 5" stroke="currentColor" strokeWidth="2" fill="none" />
                </svg>
              </span>
              .
            </span>
          </h1>

          <p
            className="text-lg md:text-2xl text-zinc-400 max-w-2xl mx-auto mb-10 leading-relaxed animate-fade-up"
            style={{ animationDelay: '0.25s' }}
          >
            Cria produtos, recebe pagamentos por referencia, acompanha as tuas vendas e organiza a entrega dos teus
            produtos. Tudo numa unica plataforma, simples e profissional — sem comissao por venda.
          </p>

          <div
            className="flex flex-col md:flex-row items-center justify-center gap-5 animate-fade-up"
            style={{ animationDelay: '0.35s' }}
          >
            <ShinyCta onClick={onGetStarted}>
              Começar teste gratuito <ArrowRight className="transition-transform group-hover:translate-x-1" />
            </ShinyCta>
            <a
              href="#passos"
              className="px-8 py-4 rounded-full bg-zinc-900 border border-zinc-800 text-zinc-300 font-medium hover:text-white hover:bg-zinc-800 transition-all flex items-center gap-2"
            >
              <Zap className="w-5 h-5" />
              Ver como funciona
            </a>
          </div>
          <p className="text-xs text-zinc-600 mt-4 font-manrope tracking-wide uppercase">
            3 dias para experimentar &middot; Sem comissao por venda
          </p>
        </div>

        {/* Logo strip */}
        <div className="w-full mt-20 border-y border-white/5 bg-white/[0.02] backdrop-blur-sm py-8 opacity-60 hover:opacity-100 transition-opacity">
          <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-center gap-6 md:gap-14">
            <p className="text-xs font-bold tracking-widest text-zinc-500 uppercase shrink-0">Pagamentos integrados:</p>
            <div className="flex flex-wrap justify-center gap-7 md:gap-14 items-center w-full font-manrope font-semibold text-zinc-300 text-sm">
              <div className="flex items-center gap-2"><div className="w-6 h-6 bg-white/15 rounded-full" />PayPay</div>
              <div className="flex items-center gap-2"><div className="w-6 h-6 bg-white/15 rounded-full" />E-Kwanza</div>
              <div className="flex items-center gap-2"><div className="w-6 h-6 bg-white/15 rounded-full" />Multicaixa Express</div>
              <div className="flex items-center gap-2"><div className="w-6 h-6 bg-white/15 rounded-full" />Meta Pixel</div>
              <div className="flex items-center gap-2"><div className="w-6 h-6 bg-white/15 rounded-full" />UTMify</div>
            </div>
          </div>
        </div>
      </section>

      {/* 4 passos */}
      <section id="passos" className="py-24 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="mb-14 text-center max-w-3xl mx-auto">
            <h2 className="text-3xl md:text-5xl font-semibold text-white tracking-tight font-manrope mb-4">
              Do produto a venda em <span className="text-[#ef233c]">4 passos</span>
            </h2>
            <p className="text-lg text-zinc-400 font-light">
              A tua proxima venda comeca aqui. Acompanha as tuas vendas, encomendas, produtos e resultados num unico painel.
            </p>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {STEPS.map((s) => (
              <div
                key={s.n}
                className="group relative overflow-hidden p-6 border border-white/10 bg-gradient-to-b from-zinc-900/50 to-black hover:border-[#ef233c]/50 transition-all rounded-xl"
              >
                <div className="text-5xl font-bold font-manrope text-transparent bg-clip-text bg-gradient-to-b from-[#ef233c] to-[#ef233c]/20 mb-4">
                  {s.n}
                </div>
                <h3 className="text-lg font-semibold text-white font-manrope mb-2">{s.title}</h3>
                <p className="text-sm text-zinc-400 leading-relaxed">{s.body}</p>
                <div className="absolute inset-0 opacity-0 group-hover:opacity-100 transition-opacity pointer-events-none rounded-xl" style={{ background: 'radial-gradient(circle at top right, rgba(239,35,60,0.12), transparent 70%)' }} />
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Features bento */}
      <section id="features" className="py-24 px-6">
        <div className="max-w-7xl mx-auto">
          <div className="mb-14 text-center max-w-3xl mx-auto">
            <h2 className="text-3xl md:text-5xl font-semibold text-white tracking-tight font-manrope mb-5">
              O sistema operativo para <br />
              <span className="text-[#ef233c]">produtores digitais</span>
            </h2>
            <p className="text-lg text-zinc-400 font-light">
              Substitui ferramentas fragmentadas por uma plataforma coesa movida a resultados.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
            {FEATURES.map((f) => (
              <div
                key={f.title}
                className={`group relative overflow-hidden p-8 border border-white/10 ${
                  f.featured ? 'bg-gradient-to-b from-zinc-900/60 to-black' : 'bg-black'
                } hover:border-white/20 transition-all rounded-xl ${f.span}`}
              >
                <div className="relative z-10 h-full flex flex-col">
                  <div className="mb-5 inline-flex p-3 rounded-lg bg-white/5 border border-white/10 text-[#ef233c] w-fit">
                    <f.icon className="w-6 h-6" />
                  </div>
                  <h3 className={`${f.featured ? 'text-2xl md:text-3xl' : 'text-xl'} font-semibold text-white font-manrope mb-3 tracking-tight`}>
                    {f.title}
                  </h3>
                  <p className="text-zinc-400 leading-relaxed">{f.body}</p>
                  {f.featured && (
                    <div className="mt-auto pt-6 flex items-center justify-between opacity-0 group-hover:opacity-100 transition-all translate-y-2 group-hover:translate-y-0">
                      <span className="text-xs font-mono text-[#ef233c]">EXPLORAR FEATURE</span>
                      <ArrowRight className="w-4 h-4 text-[#ef233c]" />
                    </div>
                  )}
                </div>
                {f.featured && (
                  <div
                    className="absolute inset-0 opacity-0 group-hover:opacity-10 transition-opacity pointer-events-none"
                    style={{ background: 'radial-gradient(circle at top right, #ef233c, transparent 70%)' }}
                  />
                )}
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Testimonial */}
      <div className="w-full bg-[#ef233c] py-16 px-6">
        <div className="max-w-4xl mx-auto text-center">
          <div className="flex justify-center gap-1 text-black mb-6">
            {[0, 1, 2, 3, 4].map((i) => (
              <svg key={i} className="w-6 h-6" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M12 2l2.9 6.26L21.5 9.3l-4.75 4.41L18 20.5 12 17l-6 3.5 1.25-6.79L2.5 9.3l6.6-1.04L12 2z" />
              </svg>
            ))}
          </div>
          <h3 className="text-2xl md:text-4xl font-bold text-black font-manrope leading-tight mb-8">
            &quot;A RIVO mudou por completo a forma como vendo. O que levava semanas agora leva horas — e sem
            comissao em cada venda.&quot;
          </h3>
          <div className="flex items-center justify-center gap-4">
            <div className="w-12 h-12 bg-black rounded-full overflow-hidden flex items-center justify-center">
              <Bot className="text-white w-6 h-6" />
            </div>
            <div className="text-left">
              <div className="text-black font-bold text-lg font-manrope">Ana Domingos</div>
              <div className="text-black/70 font-medium text-sm">Criadora de conteudo a trabalhar num produto digital</div>
            </div>
          </div>
        </div>
      </div>

      {/* Pricing */}
      <section id="precos" className="py-24 px-6 bg-black relative border-t border-white/5">
        <div className="max-w-7xl mx-auto">
          <div className="text-center mb-14">
            <h2 className="text-3xl md:text-5xl font-semibold text-white font-manrope mb-4">Precos simples e transparentes</h2>
            <p className="text-zinc-400">Planos em Kwanzas. Comeca gratis por 3 dias, cresce conforme o teu negocio.</p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
            {PLANS.map((plan) => (
              <div
                key={plan.id}
                className={`relative p-8 rounded-xl flex flex-col transition-all ${
                  plan.highlight
                    ? 'border border-[#ef233c] bg-zinc-900/40 shadow-[0_0_30px_rgba(239,35,60,0.15)] scale-[1.03] z-10'
                    : 'border border-zinc-800 bg-black hover:border-zinc-700'
                }`}
              >
                {plan.highlight && (
                  <div className="absolute -top-3 left-1/2 -translate-x-1/2 bg-[#ef233c] text-white text-[10px] font-bold uppercase tracking-widest px-3 py-1 rounded-full font-manrope">
                    Recomendado
                  </div>
                )}
                <h3 className="text-xl font-bold font-manrope mb-2 text-white">{plan.name}</h3>
                <p className="text-zinc-400 text-sm mb-6 min-h-10">{plan.tagline}</p>
                <div className="mb-6 flex items-baseline gap-1">
                  <span className="text-zinc-500 text-sm">Kz</span>
                  <span className="text-5xl font-bold text-white font-manrope">
                    {new Intl.NumberFormat('pt-PT').format(plan.priceKz)}
                  </span>
                  <span className="text-zinc-500 text-sm">/mes</span>
                </div>
                <ul className="space-y-3.5 mb-8 flex-1">
                  {plan.features.map((feat) => (
                    <li key={feat} className="flex items-start gap-3 text-sm text-zinc-300">
                      <Check className="text-[#ef233c] w-4 h-4 mt-0.5 shrink-0" /> {feat}
                    </li>
                  ))}
                </ul>
                <button
                  onClick={onGetStarted}
                  className={`w-full py-3 px-4 rounded-lg text-sm font-bold uppercase tracking-wider transition-all font-manrope ${
                    plan.highlight
                      ? 'bg-[#ef233c] hover:bg-red-700 text-white'
                      : 'bg-white/5 hover:bg-white/10 text-white border border-white/10'
                  }`}
                >
                  Comecar teste gratuito
                </button>
              </div>
            ))}
          </div>
          <p className="text-center text-zinc-600 text-sm mt-10">
            Sem comissao RIVO sobre as vendas. Apenas uma mensalidade. {kz(0)} de taxa de adesao.
          </p>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="py-24 px-6">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-3xl md:text-5xl font-semibold text-white font-manrope mb-10 text-center">
            Perguntas <span className="text-[#ef233c]">frequentes</span>
          </h2>
          <Accordion type="single" collapsible className="space-y-3">
            {FAQ_ITEMS.map((item, i) => (
              <AccordionItem
                key={item.q}
                value={`item-${i}`}
                className="border border-white/10 rounded-xl px-5 bg-white/[0.02] data-[state=open]:border-[#ef233c]/40"
              >
                <AccordionTrigger className="text-white font-manrope text-left text-sm sm:text-base hover:no-underline">
                  {item.q}
                </AccordionTrigger>
                <AccordionContent className="text-zinc-400 text-sm leading-relaxed">{item.a}</AccordionContent>
              </AccordionItem>
            ))}
          </Accordion>
        </div>
      </section>

      {/* CTA */}
      <section className="py-24 px-6 text-center bg-zinc-950/40">
        <div className="max-w-3xl mx-auto">
          <h2 className="text-4xl md:text-7xl font-bold font-manrope mb-6 tracking-tighter text-white">
            Pronto para <span className="text-[#ef233c]">vender?</span>
          </h2>
          <p className="text-lg text-zinc-400 mb-10">
            Cria a tua conta hoje, ativa o teste gratuito de 3 dias e lanca o teu primeiro produto ainda esta semana.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-5">
            <ShinyCta onClick={onGetStarted}>
              Criar conta gratis <ArrowRight className="transition-transform group-hover:translate-x-1" />
            </ShinyCta>
            <button onClick={onLogin} className="text-sm text-zinc-400 hover:text-white underline underline-offset-4 transition-colors">
              Ja tenho conta
            </button>
          </div>
        </div>
      </section>

      <LandingFooter />
    </div>
  )
}
