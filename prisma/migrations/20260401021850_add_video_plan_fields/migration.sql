-- AlterTable
ALTER TABLE "posts" ADD COLUMN     "captions" TEXT,
ADD COLUMN     "category" TEXT,
ADD COLUMN     "orderDate" TIMESTAMP(3),
ADD COLUMN     "productLink" TEXT,
ADD COLUMN     "topicDirection" TEXT;
