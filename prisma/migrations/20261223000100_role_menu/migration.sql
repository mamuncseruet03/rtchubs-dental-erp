CREATE TABLE `RoleMenu` (
    `id` VARCHAR(191) NOT NULL,
    `hospitalId` VARCHAR(191) NOT NULL,
    `role` ENUM('ADMIN', 'DOCTOR', 'RECEPTIONIST', 'LAB_TECH', 'ACCOUNTANT') NOT NULL,
    `hidden` JSON NOT NULL,

    UNIQUE INDEX `RoleMenu_hospitalId_role_key`(`hospitalId`, `role`),
    PRIMARY KEY (`id`)
) DEFAULT CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
