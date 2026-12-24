import bcrypt from 'bcryptjs'
import { Role } from '../lib/generated/prisma/enums'
import { syncCredentialAccount } from '../lib/auth-credentials'
import { prisma } from '../lib/prisma'

const DEMO_STAFF = [
  {
    role: Role.LAB_TECH,
    email: 'lab@demo-dental.com',
    password: 'LabTech@123',
    firstName: 'Arun',
    lastName: 'M',
    phone: '9876543213',
    employeeId: 'EMP004',
  },
  {
    role: Role.ACCOUNTANT,
    email: 'accounts@demo-dental.com',
    password: 'Accounts@123',
    firstName: 'Meena',
    lastName: 'R',
    phone: '9876543214',
    employeeId: 'EMP005',
  },
]

/** The demo lab technician and accountant. Safe to run again. */
export async function seedDemoLabAndAccounts(hospitalId: string) {
  for (const { role, email, password, firstName, lastName, phone, employeeId } of DEMO_STAFF) {
    const user = await prisma.user.upsert({
      where: { email },
      update: {},
      create: {
        email,
        name: `${firstName} ${lastName}`,
        password: await bcrypt.hash(password, 10),
        role,
        phone,
        hospitalId,
        isHospitalAdmin: false,
        staff: {
          create: {
            employeeId,
            firstName,
            lastName,
            phone,
            email,
            city: 'Chennai',
            state: 'Tamil Nadu',
            hospitalId,
          },
        },
      },
    })
    await syncCredentialAccount(prisma, user.id, user.password)
    console.log(`Created ${role} user:`, user.email)
  }
}
