import { pgTable, serial, text, integer, bigint, boolean, jsonb, timestamp } from 'drizzle-orm/pg-core';

export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid'),
  username: text('username').notNull().unique(),
  displayName: text('display_name'),
  avatar: text('avatar'),
  description: text('description'),
  passwordHash: text('password_hash'),
  salt: text('salt'),
  role: text('role').notNull().default('pending'),
  email: text('email'),
  emailHash: text('email_hash'),
  phone: text('phone'),
  phoneHash: text('phone_hash'),
  securityQuestion1: text('security_question_1'),
  securityAnswer1Hash: text('security_answer_1_hash'),
  securityQuestion2: text('security_question_2'),
  securityAnswer2Hash: text('security_answer_2_hash'),
  createdAt: bigint('created_at', { mode: 'number' }),
  lastLoginAt: bigint('last_login_at', { mode: 'number' }),
  failedLoginAttempts: integer('failed_login_attempts').default(0),
  lockedUntil: bigint('locked_until', { mode: 'number' }),
});

export const settings = pgTable('settings', {
  id: serial('id').primaryKey(),
  agencyId: text('agency_id').notNull().default('default_agency'),
  updatedAt: bigint('updated_at', { mode: 'number' }),
  data: jsonb('data').notNull(),
});

export const auditLogs = pgTable('audit_logs', {
  id: serial('id').primaryKey(),
  action: text('action').notNull(),
  entity: text('entity').notNull(),
  description: text('description').notNull(),
  username: text('username'),
  agencyId: text('agency_id').default('default_agency'),
  ip: text('ip'),
  userAgent: text('user_agent'),
  createdAt: bigint('created_at', { mode: 'number' }),
});

export const paymentQuotes = pgTable('payment_quotes', {
  id: serial('id').primaryKey(),
  quoteId: text('quote_id').notNull().unique(),
  dealType: text('deal_type').notNull(),
  payload: jsonb('payload').notNull(),
  signature: text('signature').notNull(),
  consumed: boolean('consumed').default(false),
  consumedAt: bigint('consumed_at', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }),
  expiresAt: bigint('expires_at', { mode: 'number' }),
});

export const customers = pgTable('customers', {
  id: serial('id').primaryKey(),
  agencyId: text('agency_id').notNull().default('default_agency'),
  fullName: text('full_name').notNull(),
  phone: text('phone').notNull(),
  nationalId: text('national_id'),
  type: text('type').default('buyer'),
  notes: text('notes'),
  createdAt: bigint('created_at', { mode: 'number' }),
});

export const properties = pgTable('properties', {
  id: serial('id').primaryKey(),
  agencyId: text('agency_id').notNull().default('default_agency'),
  title: text('title').notNull(),
  dealType: text('deal_type').notNull(),
  propertyType: text('property_type').notNull(),
  area: integer('area').notNull(),
  rooms: integer('rooms'),
  floor: integer('floor'),
  neighborhood: text('neighborhood').notNull(),
  price: bigint('price', { mode: 'number' }),
  deposit: bigint('deposit', { mode: 'number' }),
  monthlyRent: bigint('monthly_rent', { mode: 'number' }),
  features: jsonb('features').default([]),
  status: text('status').default('available'),
  ownerName: text('owner_name'),
  ownerPhone: text('owner_phone'),
  createdAt: bigint('created_at', { mode: 'number' }),
});

export const contracts = pgTable('contracts', {
  id: serial('id').primaryKey(),
  agencyId: text('agency_id').notNull().default('default_agency'),
  contractNumber: text('contract_number').notNull().unique(),
  type: text('type').notNull(),
  party1: jsonb('party1').notNull(),
  party2: jsonb('party2').notNull(),
  propertyDetails: jsonb('property_details').notNull(),
  price: bigint('price', { mode: 'number' }),
  status: text('status').default('active'),
  createdAt: bigint('created_at', { mode: 'number' }),
});

export const invoices = pgTable('invoices', {
  id: serial('id').primaryKey(),
  agencyId: text('agency_id').notNull().default('default_agency'),
  invoiceNumber: text('invoice_number').notNull().unique(),
  title: text('title').notNull(),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  status: text('status').default('pending'),
  dueDate: bigint('due_date', { mode: 'number' }),
  createdAt: bigint('created_at', { mode: 'number' }),
});

export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  agencyId: text('agency_id').notNull().default('default_agency'),
  invoiceId: integer('invoice_id'),
  amount: bigint('amount', { mode: 'number' }).notNull(),
  method: text('method').notNull(),
  referenceNumber: text('reference_number'),
  createdAt: bigint('created_at', { mode: 'number' }),
});
