-- AlterTable
ALTER TABLE "ShoppingCheck" ADD COLUMN     "expenseId" TEXT;
-- CreateIndex
CREATE UNIQUE INDEX "ShoppingCheck_expenseId_key" ON "ShoppingCheck"("expenseId");
-- AddForeignKey
ALTER TABLE "ShoppingCheck" ADD CONSTRAINT "ShoppingCheck_expenseId_fkey" FOREIGN KEY ("expenseId") REFERENCES "Expense"("id") ON DELETE CASCADE ON UPDATE CASCADE;
