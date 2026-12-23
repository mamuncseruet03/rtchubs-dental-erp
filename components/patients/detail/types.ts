import type { Annotation } from '@/components/imaging/image-annotator'

export interface Patient {
  id: string
  patientId: string
  firstName: string
  lastName: string
  email: string | null
  phone: string
  alternatePhone?: string
  dateOfBirth: string | null
  age: number | null
  isActive: boolean
  gender: string
  bloodGroup?: string
  address?: string
  city?: string
  state?: string
  pincode?: string
  occupation?: string
  emergencyContactName?: string
  emergencyContactPhone?: string
  emergencyContactRelation?: string
  emergencyContactEmail?: string | null
  billingName?: string | null
  billingTaxId?: string | null
  billingEmail?: string | null
  billingAddress?: string | null
  // The MedicalHistory record, as the API sends it.
  medicalHistory?: {
    hasAllergies: boolean
    drugAllergies: string | null
    foodAllergies: string | null
    materialAllergies: string | null
    hasDiabetes: boolean
    diabetesType: string | null
    hasHypertension: boolean
    hasHeartDisease: boolean
    heartCondition: string | null
    hasBleedingDisorder: boolean
    hasAsthma: boolean
    hasThyroid: boolean
    thyroidType: string | null
    hasHepatitis: boolean
    hepatitisType: string | null
    hasHiv: boolean
    hasEpilepsy: boolean
    isPregnant: boolean
    otherConditions: string | null
    currentMedications: string | null
    additionalNotes?: string | null
  } | null
  appointments: any[]
  treatments: any[]
  invoices: any[]
  documents: Document[]
  _count: {
    appointments: number
    treatments: number
    invoices: number
    documents: number
  }
}

export interface Document {
  id: string
  fileName: string
  originalName: string
  fileType: string
  fileSize: number
  filePath: string
  documentType: string
  description?: string
  photoCategory?: string | null
  annotations?: Annotation[]
  annotatedBy?: string
  annotatedAt?: string
  createdAt: string
  treatment?: {
    procedure: {
      name: string
    }
  }
}
