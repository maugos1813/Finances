-- AlterTable
ALTER TABLE "ShoppingItem" DROP COLUMN "checked";
-- CreateTable
CREATE TABLE "ShoppingCheck" (
    "id" TEXT NOT NULL,
    "itemId" TEXT NOT NULL,
    "week" TEXT NOT NULL,
    "price" INTEGER NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShoppingCheck_pkey" PRIMARY KEY ("id")
);
-- CreateIndex
CREATE INDEX "ShoppingCheck_week_idx" ON "ShoppingCheck"("week");
-- CreateIndex
CREATE UNIQUE INDEX "ShoppingCheck_itemId_week_key" ON "ShoppingCheck"("itemId", "week");
-- AddForeignKey
ALTER TABLE "ShoppingCheck" ADD CONSTRAINT "ShoppingCheck_itemId_fkey" FOREIGN KEY ("itemId") REFERENCES "ShoppingItem"("id") ON DELETE CASCADE ON UPDATE CASCADE;
