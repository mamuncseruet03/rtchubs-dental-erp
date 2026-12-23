-- The patient record: more tooth findings, notes, photo categories, and the
-- treatment recorded for a planned procedure.
ALTER TABLE `DentalChartEntry` MODIFY `condition` ENUM('HEALTHY', 'CARIES', 'FILLED', 'CROWN', 'BRIDGE', 'IMPLANT', 'ROOT_CANAL', 'EXTRACTION', 'MISSING', 'FRACTURED', 'SENSITIVE', 'MOBILITY', 'ABSCESS', 'PERIODONTAL', 'INCIPIENT_CARIES', 'PULPITIS', 'PIGMENTATION', 'PERIAPICAL_SMALL', 'PERIAPICAL_MEDIUM', 'PERIAPICAL_LARGE', 'ROTATED', 'DISPLACED', 'UNERUPTED', 'VENEER', 'INLAY', 'POST', 'SEALANT', 'DENTURE', 'BRACKET') NOT NULL;

ALTER TABLE `Document` ADD COLUMN `noteId` VARCHAR(191) NULL,
    ADD COLUMN `photoCategory` ENUM('INTRAORAL', 'EXTRAORAL', 'BEFORE_AFTER') NULL;

ALTER TABLE `TreatmentPlanItem` ADD COLUMN `treatmentId` VARCHAR(191) NULL;

CREATE TABLE `PatientNote` (
    `id` VARCHAR(191) NOT NULL,
    `hospitalId` VARCHAR(191) NOT NULL,
    `patientId` VARCHAR(191) NOT NULL,
    `authorId` VARCHAR(191) NULL,
    `type` ENUM('ADMINISTRATIVE', 'DIAGNOSIS', 'TREATMENT', 'PLAN') NOT NULL DEFAULT 'ADMINISTRATIVE',
    `body` TEXT NOT NULL,
    `toothNumber` INTEGER NULL,
    `treatmentPlanId` VARCHAR(191) NULL,
    `createdAt` DATETIME(3) NOT NULL DEFAULT CURRENT_TIMESTAMP(3),
    `updatedAt` DATETIME(3) NOT NULL,
    `deletedAt` DATETIME(3) NULL,

    INDEX `PatientNote_hospitalId_idx`(`hospitalId`),
    INDEX `PatientNote_patientId_createdAt_idx`(`patientId`, `createdAt`),
    INDEX `PatientNote_authorId_idx`(`authorId`),
    INDEX `PatientNote_treatmentPlanId_idx`(`treatmentPlanId`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

CREATE INDEX `Document_noteId_idx` ON `Document`(`noteId`);

CREATE UNIQUE INDEX `TreatmentPlanItem_treatmentId_key` ON `TreatmentPlanItem`(`treatmentId`);

ALTER TABLE `PatientNote` ADD CONSTRAINT `PatientNote_hospitalId_fkey` FOREIGN KEY (`hospitalId`) REFERENCES `Hospital`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `PatientNote` ADD CONSTRAINT `PatientNote_patientId_fkey` FOREIGN KEY (`patientId`) REFERENCES `Patient`(`id`) ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE `PatientNote` ADD CONSTRAINT `PatientNote_authorId_fkey` FOREIGN KEY (`authorId`) REFERENCES `User`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `PatientNote` ADD CONSTRAINT `PatientNote_treatmentPlanId_fkey` FOREIGN KEY (`treatmentPlanId`) REFERENCES `TreatmentPlan`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `TreatmentPlanItem` ADD CONSTRAINT `TreatmentPlanItem_treatmentId_fkey` FOREIGN KEY (`treatmentId`) REFERENCES `Treatment`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;

ALTER TABLE `Document` ADD CONSTRAINT `Document_noteId_fkey` FOREIGN KEY (`noteId`) REFERENCES `PatientNote`(`id`) ON DELETE SET NULL ON UPDATE CASCADE;
