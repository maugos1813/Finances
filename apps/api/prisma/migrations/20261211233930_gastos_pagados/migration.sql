-- AlterTable
ALTER TABLE "Expense" ADD COLUMN     "paid" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "receiptKey" TEXT;
