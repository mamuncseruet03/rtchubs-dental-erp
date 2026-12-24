-- The visit a planned procedure is booked in, and recalls: patients to invite back.
ALTER TABLE `TreatmentPlanItem` ADD COLUMN `appointmentId` VARCHAR(191) NULL;

CREATE TABLE `Recall` (
    `id` VARCHAR(191) NOT NULL,
    `hospitalId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `reason` ENUM('CHECK_UP', 'CLEANING', 'FOLLOW_UP', 'TREATMENT', 'OTHER') NOT NULL DEFAULT 'CHECK_UP',
    `dueDate` DATE NOT NULL,
    `notes` VARCHAR(191) NULL,
    `status` ENUM('OPEN', 'BOOKED', 'DONE', 'DISMISSED') NOT NULL DEFAULT 'OPEN',
    `appointmentId` VARCHAR(191) NULL,
    `lastRemindedAt` DATETIME(3) NULL,
    `remindError` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,

    INDEX `Recall_hospitalId_status_dueDate_idx`(`hospitalId`, `status`, `dueDate`),
    INDEX `Recall_patientId_idx`(`patientId`),
    INDEX `Recall_appointmentId_idx`(`appointmentId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `TreatmentPlanItem_appointmentId_idx` ON `TreatmentPlanItem`(`appointmentId`);
ALTER TABLE `TreatmentPlanItem` ADD CONSTRAINT `TreatmentPlanItem_appointmentId_fkey` FOREIGN KEY (`appointmentId`) REFERENCES `Appointment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE `Recall` ADD CONSTRAINT `Recall_hospitalId_fkey` FOREIGN KEY (`hospitalId`) REFERENCES `Hospital`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Recall` ADD CONSTRAINT `Recall_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE `Recall` ADD CONSTRAINT `Recall_appointmentId_fkey` FOREIGN KEY (`appointmentId`) REFERENCES `Appointment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
