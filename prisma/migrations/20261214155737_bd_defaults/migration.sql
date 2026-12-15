-- AlterTable
ALTER TABLE `Hospital` MODIFY `country` VARCHAR(191) NOT NULL DEFAULT 'BD',
    MODIFY `currency` VARCHAR(191) NOT NULL DEFAULT 'BDT';

-- AlterTable
ALTER TABLE `PaymentGatewayConfig` ADD COLUMN `bkashAppKey` VARCHAR(191) NULL,
    ADD COLUMN `bkashAppSecret` VARCHAR(191) NULL,
    ADD COLUMN `bkashPassword` VARCHAR(191) NULL,
    ADD COLUMN `bkashUsername` VARCHAR(191) NULL,
    ADD COLUMN `sslcommerzStoreId` VARCHAR(191) NULL,
    ADD COLUMN `sslcommerzStorePassword` VARCHAR(191) NULL,
    MODIFY `provider` ENUM('RAZORPAY', 'PHONEPE', 'PAYTM', 'BKASH', 'SSLCOMMERZ') NOT NULL;
