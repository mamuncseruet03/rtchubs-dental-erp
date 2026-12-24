'use client'

import { useState } from 'react'
import { useTranslations } from 'next-intl'
import { useClinicFormatters } from '@/components/i18n/clinic-locale-provider'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { useConfirmDialog } from '@/components/ui/confirm-dialog'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from '@/components/ui/dialog'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select'
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table'
import { Textarea } from '@/components/ui/textarea'
import {
  Download,
  Eye,
  FileCheck,
  FileImage,
  FileScan,
  FileText,
  FolderOpen,
  Loader2,
  MoreHorizontal,
  Pen,
  Trash2,
  Upload,
} from 'lucide-react'
import { ImageViewer } from '@/components/imaging/image-viewer'
import { ImageAnnotator, type Annotation } from '@/components/imaging/image-annotator'
import { ImageCompare } from '@/components/imaging/image-compare'
import { useToast } from '@/hooks/use-toast'
import { uploadUrl } from '@/lib/storage/keys'
import type { Document, Patient } from './types'

const DOCUMENT_TYPES = [
  { value: 'XRAY', label: 'X-Ray', icon: FileScan },
  { value: 'CT_SCAN', label: 'CT Scan', icon: FileScan },
  { value: 'PHOTO', label: 'Photo', icon: FileImage },
  { value: 'CONSENT_FORM', label: 'Consent Form', icon: FileCheck },
  { value: 'PRESCRIPTION', label: 'Prescription', icon: FileText },
  { value: 'LAB_REPORT', label: 'Lab Report', icon: FileText },
  { value: 'INSURANCE', label: 'Insurance', icon: FileText },
  { value: 'ID_PROOF', label: 'ID Proof', icon: FileText },
  { value: 'OTHER', label: 'Other', icon: FolderOpen },
]

function formatFileSize(bytes: number): string {
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / (1024 * 1024)).toFixed(1) + ' MB'
}

function getDocumentTypeIcon(type: string) {
  const docType = DOCUMENT_TYPES.find((d) => d.value === type)
  return docType?.icon || FileText
}

/** The gallery's groups: X-rays by their document type, photos by category. */
const GROUPS = ['INTRAORAL', 'EXTRAORAL', 'XRAY', 'BEFORE_AFTER', 'OTHER'] as const
const PHOTO_CATEGORIES = ['INTRAORAL', 'EXTRAORAL', 'BEFORE_AFTER'] as const
const groupOf = (doc: Document) =>
  ['XRAY', 'CT_SCAN'].includes(doc.documentType) ? 'XRAY' : (doc.photoCategory ?? 'OTHER')
const PAGE = 60

interface PatientDocumentsProps {
  patient: Patient
  onChanged: () => void
  /** Only the images, as pictures. */
  gallery?: boolean
}

/** A patient's files: as a list, or their photos and X-rays as a gallery. */
export function PatientDocuments({ patient, onChanged, gallery = false }: PatientDocumentsProps) {
  const t = useTranslations('patients.detail')
  const tGallery = useTranslations('record.gallery')
  const tCommon = useTranslations('common')
  const fmt = useClinicFormatters()
  const { toast } = useToast()
  const { confirm, ConfirmDialogComponent } = useConfirmDialog()
  const docTypeLabel = (type: string) => (t.has(`docTypes.${type}`) ? t(`docTypes.${type}`) : type)
  const [group, setGroup] = useState<string>('all')
  const [limit, setLimit] = useState(PAGE)
  const [photoCategory, setPhotoCategory] = useState('')

  // Document upload state
  const [uploadDialogOpen, setUploadDialogOpen] = useState(false)
  const [uploading, setUploading] = useState(false)
  const [uploadFile, setUploadFile] = useState<File | null>(null)
  const [uploadType, setUploadType] = useState(gallery ? 'PHOTO' : '')
  const [uploadDescription, setUploadDescription] = useState('')

  // Document view state
  const [viewDocument, setViewDocument] = useState<Document | null>(null)
  const [viewerIndex, setViewerIndex] = useState(0)
  const [pdfPreview, setPdfPreview] = useState<Document | null>(null)

  // Annotation state
  const [annotateDocument, setAnnotateDocument] = useState<Document | null>(null)

  // Compare state
  const [compareMode, setCompareMode] = useState(false)
  const [compareSelection, setCompareSelection] = useState<Document[]>([])
  const [compareOpen, setCompareOpen] = useState(false)

  const handleUploadDocument = async () => {
    if (!uploadFile || !uploadType) {
      toast({
        variant: 'destructive',
        title: t('error'),
        description: t('selectFileType'),
      })
      return
    }

    try {
      setUploading(true)

      const formData = new FormData()
      formData.append('file', uploadFile)
      formData.append('documentType', uploadType)
      if (uploadDescription) {
        formData.append('description', uploadDescription)
      }

      if (uploadType === 'PHOTO' && photoCategory) {
        formData.append('photoCategory', photoCategory)
      }

      const response = await fetch(`/api/patients/${patient.id}/documents`, {
        method: 'POST',
        body: formData,
      })

      if (!response.ok) {
        const error = await response.json()
        throw new Error(error.error || t('uploadFailed'))
      }

      toast({
        title: t('success'),
        description: t('uploadSuccess'),
      })

      setUploadDialogOpen(false)
      setUploadFile(null)
      setUploadType(gallery ? 'PHOTO' : '')
      setPhotoCategory('')
      setUploadDescription('')
      onChanged()
    } catch (error: any) {
      toast({
        variant: 'destructive',
        title: t('error'),
        description: error.message || t('uploadFailed'),
      })
    } finally {
      setUploading(false)
    }
  }

  const handleDownloadDocument = async (doc: Document) => {
    try {
      const response = await fetch(`/api/patients/${patient.id}/documents/${doc.id}?download=true`)
      if (!response.ok) throw new Error(t('downloadFailed'))

      const blob = await response.blob()
      const url = window.URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = doc.originalName
      document.body.appendChild(a)
      a.click()
      window.URL.revokeObjectURL(url)
      document.body.removeChild(a)
    } catch (error) {
      toast({
        variant: 'destructive',
        title: t('error'),
        description: t('downloadFailed'),
      })
    }
  }

  const handleDeleteDocument = async (docId: string) => {
    const ok = await confirm({
      title: t('deleteConfirmTitle'),
      description: t('deleteConfirmDesc'),
      confirmLabel: t('delete'),
    })
    if (!ok) return

    try {
      const response = await fetch(`/api/patients/${patient.id}/documents/${docId}`, {
        method: 'DELETE',
      })

      if (!response.ok) throw new Error(t('deleteFailed'))

      toast({
        title: t('success'),
        description: t('deleteSuccess'),
      })
      onChanged()
    } catch (error) {
      toast({
        variant: 'destructive',
        title: t('error'),
        description: t('deleteFailed'),
      })
    }
  }

  // Save annotations for a document
  const handleSaveAnnotations = async (docId: string, annotations: Annotation[]) => {
    const response = await fetch(`/api/patients/${patient.id}/documents/${docId}/annotations`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ annotations }),
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.error || t('saveAnnotationsFailed'))
    }
    toast({ title: t('annotationsSaved') })
    onChanged()
  }

  const allImages = patient.documents.filter((d) => d.fileType.startsWith('image/'))
  const imageDocuments =
    gallery && group !== 'all' ? allImages.filter((d) => groupOf(d) === group) : allImages

  // Get image list for viewer navigation
  const viewerImages = imageDocuments.map((d) => ({
    src: uploadUrl(d.filePath),
    title: d.originalName,
    subtitle: docTypeLabel(d.documentType),
  }))

  // Images open in the image viewer, PDFs in a dialog. Browsers cannot render Word files.
  const canPreview = (doc: Document) =>
    doc.fileType.startsWith('image/') || doc.fileType === 'application/pdf'

  const handlePreviewDocument = (doc: Document) => {
    if (doc.fileType === 'application/pdf') {
      setPdfPreview(doc)
      return
    }
    setViewerIndex(
      Math.max(
        imageDocuments.findIndex((d) => d.id === doc.id),
        0
      )
    )
    setViewDocument(doc)
  }

  // Handle compare selection
  const handleToggleCompare = (doc: Document) => {
    setCompareSelection((prev) => {
      const exists = prev.find((d) => d.id === doc.id)
      if (exists) return prev.filter((d) => d.id !== doc.id)
      if (prev.length >= 2) return [prev[1], doc]
      return [...prev, doc]
    })
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center justify-between">
          <div>
            <CardTitle>{gallery ? tGallery('title') : t('documentsTitle')}</CardTitle>
            <CardDescription>
              {gallery ? tGallery('description') : t('documentsDesc')}
            </CardDescription>
          </div>
          <div className="flex items-center gap-2">
            {imageDocuments.length >= 2 && (
              <Button
                variant={compareMode ? 'default' : 'outline'}
                size="sm"
                onClick={() => {
                  setCompareMode((m) => !m)
                  setCompareSelection([])
                }}
              >
                {compareMode ? t('cancelCompare') : t('compare')}
              </Button>
            )}
            {compareMode && compareSelection.length === 2 && (
              <Button size="sm" onClick={() => setCompareOpen(true)}>
                {t('compareSelected')}
              </Button>
            )}
            <Dialog open={uploadDialogOpen} onOpenChange={setUploadDialogOpen}>
              <DialogTrigger asChild>
                <Button>
                  <Upload className="h-4 w-4 mr-2" />
                  {gallery ? tGallery('add') : t('uploadDocument')}
                </Button>
              </DialogTrigger>
              <DialogContent>
                <DialogHeader>
                  <DialogTitle>{t('uploadDocument')}</DialogTitle>
                  <DialogDescription>{t('uploadDialogDesc')}</DialogDescription>
                </DialogHeader>
                <div className="space-y-4 py-4">
                  <div className="space-y-2">
                    <Label htmlFor="file">{t('file')}</Label>
                    <Input
                      id="file"
                      type="file"
                      accept=".jpg,.jpeg,.png,.gif,.webp,.pdf,.doc,.docx"
                      onChange={(e) => setUploadFile(e.target.files?.[0] || null)}
                    />
                    <p className="text-xs text-muted-foreground">{t('supportedFormats')}</p>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="type">{t('documentType')}</Label>
                    <Select value={uploadType} onValueChange={setUploadType}>
                      <SelectTrigger>
                        <SelectValue placeholder={t('selectType')} />
                      </SelectTrigger>
                      <SelectContent>
                        {DOCUMENT_TYPES.map((type) => (
                          <SelectItem key={type.value} value={type.value}>
                            {docTypeLabel(type.value)}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  {uploadType === 'PHOTO' && (
                    <div className="space-y-2">
                      <Label>{tGallery('category')}</Label>
                      <Select value={photoCategory} onValueChange={setPhotoCategory}>
                        <SelectTrigger aria-label={tGallery('category')}>
                          <SelectValue placeholder={tGallery('group.OTHER')} />
                        </SelectTrigger>
                        <SelectContent>
                          {PHOTO_CATEGORIES.map((c) => (
                            <SelectItem key={c} value={c}>
                              {tGallery(`group.${c}`)}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div className="space-y-2">
                    <Label htmlFor="description">{t('descriptionOptional')}</Label>
                    <Textarea
                      id="description"
                      placeholder={t('descriptionPlaceholder')}
                      value={uploadDescription}
                      onChange={(e) => setUploadDescription(e.target.value)}
                    />
                  </div>
                </div>
                <DialogFooter>
                  <Button variant="outline" onClick={() => setUploadDialogOpen(false)}>
                    {tCommon('actions.cancel')}
                  </Button>
                  <Button onClick={handleUploadDocument} disabled={uploading}>
                    {uploading && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
                    {t('upload')}
                  </Button>
                </DialogFooter>
              </DialogContent>
            </Dialog>
          </div>
        </CardHeader>
        <CardContent>
          {gallery ? (
            <div className="space-y-4">
              <div className="flex flex-wrap gap-2" role="group">
                {['all', ...GROUPS].map((g) => (
                  <Button
                    key={g}
                    size="sm"
                    variant={group === g ? 'default' : 'outline'}
                    aria-pressed={group === g}
                    onClick={() => setGroup(g)}
                  >
                    {tGallery(`group.${g}`)}
                  </Button>
                ))}
              </div>
              {imageDocuments.length === 0 && (
                <p className="py-12 text-center text-muted-foreground">{tGallery('empty')}</p>
              )}
              <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
                {imageDocuments.slice(0, limit).map((doc) => {
                  const chosen = compareSelection.some((d) => d.id === doc.id)
                  return (
                    <li key={doc.id}>
                      <button
                        type="button"
                        aria-pressed={compareMode ? chosen : undefined}
                        className={`block w-full overflow-hidden rounded-md border text-left hover:border-primary ${chosen ? 'ring-2 ring-primary' : ''}`}
                        onClick={() =>
                          compareMode ? handleToggleCompare(doc) : handlePreviewDocument(doc)
                        }
                      >
                        <img
                          src={uploadUrl(doc.filePath)}
                          alt={doc.description || doc.originalName}
                          loading="lazy"
                          className="aspect-square w-full bg-muted object-cover"
                        />
                        <span className="block truncate px-2 pt-1 text-sm">
                          {doc.description || doc.originalName}
                        </span>
                        <span className="block px-2 pb-1 text-xs text-muted-foreground">
                          {fmt.formatDate(doc.createdAt)}
                        </span>
                      </button>
                    </li>
                  )
                })}
              </ul>
              {imageDocuments.length > limit && (
                <Button variant="outline" onClick={() => setLimit(limit + PAGE)}>
                  {tGallery('more')}
                </Button>
              )}
            </div>
          ) : patient.documents.length === 0 ? (
            <div className="flex flex-col items-center justify-center h-[200px] text-center">
              <FolderOpen className="h-12 w-12 text-muted-foreground mb-4" />
              <p className="text-muted-foreground">{t('noDocuments')}</p>
              <p className="text-sm text-muted-foreground">{t('noDocumentsHint')}</p>
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  {compareMode && <TableHead className="w-10" />}
                  <TableHead>{t('colDocument')}</TableHead>
                  <TableHead>{t('colType')}</TableHead>
                  <TableHead>{t('colSize')}</TableHead>
                  <TableHead>{t('colDate')}</TableHead>
                  <TableHead className="text-right">{t('colActions')}</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {patient.documents.map((doc) => {
                  const IconComponent = getDocumentTypeIcon(doc.documentType)
                  const isImage = doc.fileType.startsWith('image/')
                  const isSelected = compareSelection.some((d) => d.id === doc.id)
                  return (
                    <TableRow key={doc.id} className={isSelected ? 'bg-blue-50' : ''}>
                      {compareMode && (
                        <TableCell>
                          {isImage && (
                            <input
                              type="checkbox"
                              checked={isSelected}
                              onChange={() => handleToggleCompare(doc)}
                              className="h-4 w-4"
                            />
                          )}
                        </TableCell>
                      )}
                      <TableCell>
                        <div className="flex items-center gap-3">
                          {isImage ? (
                            <div
                              className="flex h-10 w-10 items-center justify-center rounded bg-muted overflow-hidden cursor-pointer"
                              onClick={() => handlePreviewDocument(doc)}
                            >
                              <img
                                src={uploadUrl(doc.filePath)}
                                alt=""
                                className="h-10 w-10 object-cover"
                              />
                            </div>
                          ) : (
                            <div className="flex h-10 w-10 items-center justify-center rounded bg-muted">
                              <IconComponent className="h-5 w-5 text-muted-foreground" />
                            </div>
                          )}
                          <div>
                            <p className="font-medium">{doc.originalName}</p>
                            {doc.description && (
                              <p className="text-sm text-muted-foreground">{doc.description}</p>
                            )}
                            {doc.annotations && (doc.annotations as Annotation[]).length > 0 && (
                              <Badge variant="secondary" className="text-xs mt-0.5">
                                {t('annotations', {
                                  count: (doc.annotations as Annotation[]).length,
                                })}
                              </Badge>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline">{docTypeLabel(doc.documentType)}</Badge>
                      </TableCell>
                      <TableCell>{formatFileSize(doc.fileSize)}</TableCell>
                      <TableCell>{fmt.formatDate(doc.createdAt)}</TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        {canPreview(doc) && (
                          <Button
                            variant="ghost"
                            size="icon"
                            title={t('preview')}
                            aria-label={t('preview')}
                            onClick={() => handlePreviewDocument(doc)}
                          >
                            <Eye className="h-4 w-4" />
                          </Button>
                        )}
                        <DropdownMenu>
                          <DropdownMenuTrigger asChild>
                            <Button variant="ghost" size="icon">
                              <MoreHorizontal className="h-4 w-4" />
                            </Button>
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            {isImage && (
                              <>
                                <DropdownMenuItem onClick={() => setAnnotateDocument(doc)}>
                                  <Pen className="h-4 w-4 mr-2" />
                                  {t('annotate')}
                                </DropdownMenuItem>
                              </>
                            )}
                            <DropdownMenuItem onClick={() => handleDownloadDocument(doc)}>
                              <Download className="h-4 w-4 mr-2" />
                              {t('download')}
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem
                              className="text-destructive"
                              onClick={() => handleDeleteDocument(doc.id)}
                            >
                              <Trash2 className="h-4 w-4 mr-2" />
                              {t('delete')}
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  )
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>

      {/* Image Viewer */}
      {viewDocument && (
        <ImageViewer
          open={!!viewDocument}
          onOpenChange={(open) => {
            if (!open) setViewDocument(null)
          }}
          src={uploadUrl(viewDocument.filePath)}
          title={viewDocument.originalName}
          subtitle={viewDocument.description || docTypeLabel(viewDocument.documentType)}
          images={viewerImages}
          currentIndex={viewerIndex}
          onIndexChange={(idx) => {
            setViewerIndex(idx)
            setViewDocument(imageDocuments[idx])
          }}
          onDownload={() => handleDownloadDocument(viewDocument)}
          onAnnotate={() => {
            setViewDocument(null)
            setAnnotateDocument(viewDocument)
          }}
          onCompare={
            imageDocuments.length >= 2
              ? () => {
                  setViewDocument(null)
                  setCompareMode(true)
                }
              : undefined
          }
        />
      )}

      {/* PDF Preview */}
      <Dialog open={!!pdfPreview} onOpenChange={(open) => !open && setPdfPreview(null)}>
        {pdfPreview && (
          <DialogContent className="flex h-[90vh] max-w-5xl flex-col">
            <DialogHeader>
              <DialogTitle className="truncate pr-8">{pdfPreview.originalName}</DialogTitle>
              <DialogDescription>
                {pdfPreview.description || docTypeLabel(pdfPreview.documentType)}
              </DialogDescription>
            </DialogHeader>
            <iframe
              src={uploadUrl(pdfPreview.filePath)}
              title={pdfPreview.originalName}
              className="min-h-0 w-full flex-1 rounded border"
            />
            <DialogFooter>
              <Button variant="outline" onClick={() => handleDownloadDocument(pdfPreview)}>
                <Download className="h-4 w-4 mr-2" />
                {t('download')}
              </Button>
            </DialogFooter>
          </DialogContent>
        )}
      </Dialog>

      {/* Image Annotator */}
      {annotateDocument && (
        <ImageAnnotator
          open={!!annotateDocument}
          onOpenChange={(open) => {
            if (!open) setAnnotateDocument(null)
          }}
          src={uploadUrl(annotateDocument.filePath)}
          title={annotateDocument.originalName}
          annotations={(annotateDocument.annotations as Annotation[]) || []}
          onSave={(anns) => handleSaveAnnotations(annotateDocument.id, anns)}
        />
      )}

      {/* Image Compare */}
      {compareSelection.length === 2 && (
        <ImageCompare
          open={compareOpen}
          onOpenChange={setCompareOpen}
          before={{
            src: uploadUrl(compareSelection[0].filePath),
            title: compareSelection[0].originalName,
            date: fmt.formatDate(compareSelection[0].createdAt),
          }}
          after={{
            src: uploadUrl(compareSelection[1].filePath),
            title: compareSelection[1].originalName,
            date: fmt.formatDate(compareSelection[1].createdAt),
          }}
        />
      )}
      {ConfirmDialogComponent}
    </div>
  )
}
