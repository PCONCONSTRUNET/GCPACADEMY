# Mentoria GCP — Plataforma de Cursos, Assinaturas e Área de Membros

Sistema web **mobile-first** construído com **Next.js (App Router)**, **Supabase (Auth + PostgreSQL + RLS)** e **Mercado Pago (Pix, Cartão e Assinaturas)** para a **Mentoria GCP**.

## 1. Configuração do Supabase

1. Crie um projeto no [Supabase](https://supabase.com).
2. Abra o **SQL Editor** e execute o arquivo [`supabase/schema.sql`](supabase/schema.sql).
3. Copie `.env.local.example` para `.env.local` e preencha:
   - `NEXT_PUBLIC_SUPABASE_URL`
   - `NEXT_PUBLIC_SUPABASE_ANON_KEY`
   - `SUPABASE_SERVICE_ROLE_KEY`
4. Crie sua conta em `/cadastro` e promova seu usuário a **Admin Geral** rodando no SQL Editor:
   ```sql
   update public.profiles set role = 'admin' where email = 'seu-email@dominio.com';
   ```

## 2. Configuração do Mercado Pago

1. Em [Mercado Pago Developers](https://www.mercadopago.com.br/developers), crie uma aplicação e copie:
   - `MERCADOPAGO_ACCESS_TOKEN`
   - `NEXT_PUBLIC_MERCADOPAGO_PUBLIC_KEY`
2. Configure o Webhook apontando para:
   `https://SEU-DOMINIO/api/webhooks/mercadopago`
   e opcionalmente preencha `MERCADOPAGO_WEBHOOK_SECRET`.

## 3. Rodar localmente

```bash
npm install
npm run dev
```

> Enquanto as chaves não forem preenchidas no `.env.local`, o sistema funciona em **Modo Preview Local** para você testar todo o layout mobile, checkout sandbox, área de membros e painel admin.
