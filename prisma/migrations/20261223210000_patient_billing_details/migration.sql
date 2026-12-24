-- AlterTable
ALTER TABLE `Patient` ADD COLUMN `emergencyContactEmail` VARCHAR(191) NULL,
    ADD COLUMN `billingName` VARCHAR(191) NULL,
    ADD COLUMN `billingTaxId` VARCHAR(191) NULL,
    ADD COLUMN `billingEmail` VARCHAR(191) NULL,
    ADD COLUMN `billingAddress` TEXT NULL;
