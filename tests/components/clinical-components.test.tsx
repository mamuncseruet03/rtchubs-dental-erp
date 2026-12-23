// @ts-nocheck
/**
 * Clinical Component Tests
 * - DentalChart (interactive dental chart with tooth click, condition dialog)
 * - Dental3DViewer (SVG arch viewer with zoom, fullscreen, tooth inspect)
 */
import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen, fireEvent, waitFor } from '@testing-library/react'
import React from 'react'

// ---------------------------------------------------------------------------
// Mocks
// ---------------------------------------------------------------------------

vi.mock('@/lib/utils', () => ({
  cn: (...args: unknown[]) => args.filter(Boolean).join(' '),
}))

vi.mock('lucide-react', async (importOriginal) => {
  const icon = (name: string) =>
    React.forwardRef((props: any, ref: any) =>
      React.createElement('svg', { ...props, ref, 'data-testid': `lucide-${name}` })
    )
  const actual = (await importOriginal()) as any
  const handler = { get: (_: any, p: string) => actual[p] || icon(p) }
  return new Proxy(actual, handler)
})

vi.mock('date-fns', () => ({
  format: (date: any, fmt: string) => new Date(date).toLocaleDateString(),
}))

vi.mock('next/link', () => ({
  default: ({ children, href }: any) => <a href={href}>{children}</a>,
}))

// UI mocks
vi.mock('@/components/ui/card', () => ({
  Card: ({ children, className }: any) => (
    <div data-testid="card" className={className}>
      {children}
    </div>
  ),
  CardContent: ({ children, className }: any) => (
    <div data-testid="card-content" className={className}>
      {children}
    </div>
  ),
  CardHeader: ({ children }: any) => <div data-testid="card-header">{children}</div>,
  CardTitle: ({ children }: any) => <h3 data-testid="card-title">{children}</h3>,
  CardDescription: ({ children }: any) => <p data-testid="card-desc">{children}</p>,
}))

vi.mock('@/components/ui/badge', () => ({
  Badge: ({ children, variant }: any) => (
    <span data-testid="badge" data-variant={variant}>
      {children}
    </span>
  ),
}))

vi.mock('@/components/ui/skeleton', () => ({
  Skeleton: ({ className }: any) => <div data-testid="skeleton" className={className} />,
}))

vi.mock('@/components/ui/button', () => ({
  Button: React.forwardRef(({ children, onClick, disabled, variant, ...rest }: any, ref: any) => (
    <button onClick={onClick} disabled={disabled} data-variant={variant} ref={ref} {...rest}>
      {children}
    </button>
  )),
}))

vi.mock('@/components/ui/label', () => ({
  Label: ({ children }: any) => <label>{children}</label>,
}))

vi.mock('@/components/ui/textarea', () => ({
  Textarea: (props: any) => <textarea {...props} />,
}))

vi.mock('@/components/ui/dialog', () => ({
  Dialog: ({ children, open, onOpenChange }: any) => {
    return (
      <div data-testid="dialog" data-open={String(!!open)}>
        {open ? children : null}
      </div>
    )
  },
  DialogContent: ({ children }: any) => <div data-testid="dialog-content">{children}</div>,
  DialogHeader: ({ children }: any) => <div>{children}</div>,
  DialogTitle: ({ children }: any) => <h2 data-testid="dialog-title">{children}</h2>,
  DialogDescription: ({ children }: any) => <p>{children}</p>,
  DialogFooter: ({ children }: any) => <div data-testid="dialog-footer">{children}</div>,
}))

vi.mock('@/components/ui/select', () => ({
  Select: ({ children, value, onValueChange }: any) => (
    <div data-testid="select" data-value={value}>
      {children}
    </div>
  ),
  SelectContent: ({ children }: any) => <div>{children}</div>,
  SelectItem: ({ children, value }: any) => <option value={value}>{children}</option>,
  SelectTrigger: ({ children }: any) => <div>{children}</div>,
  SelectValue: () => <span />,
}))

vi.mock('@/components/ui/checkbox', () => ({
  Checkbox: ({ id, checked, onCheckedChange }: any) => (
    <input
      type="checkbox"
      id={id}
      checked={checked}
      onChange={(e) => onCheckedChange(e.target.checked)}
      data-testid={`checkbox-${id}`}
    />
  ),
}))

vi.mock('@/components/ui/tooltip', () => ({
  Tooltip: ({ children }: any) => <div>{children}</div>,
  TooltipContent: ({ children }: any) => <div role="tooltip">{children}</div>,
  TooltipTrigger: ({ children }: any) => <div>{children}</div>,
  TooltipProvider: ({ children }: any) => <div>{children}</div>,
}))

const mockToast = vi.fn()
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: mockToast }),
}))

// ---------------------------------------------------------------------------
// Imports
// ---------------------------------------------------------------------------

// ---------------------------------------------------------------------------
// Dental3DViewer Tests (SVG-based viewer)
// ---------------------------------------------------------------------------
import Dental3DViewer from '@/components/imaging/dental-3d-viewer'

describe('Dental3DViewer', () => {
  const mockChartData = [
    { toothNumber: 11, condition: 'HEALTHY' },
    { toothNumber: 21, condition: 'CARIES', severity: 'MODERATE', notes: 'Deep cavity' },
    { toothNumber: 36, condition: 'MISSING' },
  ]

  beforeEach(() => {
    vi.clearAllMocks()
    vi.mocked(global.fetch).mockResolvedValue({
      ok: true,
      json: async () => ({ chartData: {} }),
    } as Response)
  })

  it('renders without crashing', () => {
    render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    expect(screen.getByText('Interactive Dental Viewer')).toBeInTheDocument()
  })

  it('renders SVG element', () => {
    const { container } = render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    const svg = container.querySelector('svg')
    expect(svg).toBeInTheDocument()
    // SVG should have a viewBox attribute
    expect(svg?.getAttribute('viewBox')).toContain('0 0')
  })

  it('renders view angle buttons (Full, Upper, Lower)', () => {
    render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    expect(screen.getByText('Full')).toBeInTheDocument()
    expect(screen.getByText('Upper')).toBeInTheDocument()
    expect(screen.getByText('Lower')).toBeInTheDocument()
  })

  it('renders zoom and control buttons', () => {
    render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    const buttons = screen.getAllByRole('button')
    // Full, Upper, Lower, ZoomIn, ZoomOut, Reset, Fullscreen = 7+
    expect(buttons.length).toBeGreaterThanOrEqual(7)
  })

  it('renders condition legend', () => {
    render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    expect(screen.getByText('Legend')).toBeInTheDocument()
    // Condition names may appear in both legend and overview panel
    expect(screen.getAllByText('Healthy').length).toBeGreaterThanOrEqual(1)
    expect(screen.getAllByText('Caries').length).toBeGreaterThanOrEqual(1)
  })

  it('shows overview panel with present teeth count', () => {
    render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    expect(screen.getByText('Overview')).toBeInTheDocument()
    expect(screen.getByText('Present Teeth')).toBeInTheDocument()
    // 32 - 1 MISSING = 31
    expect(screen.getByText('31/32')).toBeInTheDocument()
  })

  it('renders SVG with viewBox for arch layout', () => {
    const { container } = render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    const svg = container.querySelector('svg')
    expect(svg).toBeTruthy()
    const viewBox = svg?.getAttribute('viewBox') || ''
    // Front view: viewBox starts with "0 0 620"
    expect(viewBox).toMatch(/^0 0 \d+ \d+$/)
  })

  it('renders in readOnly mode without crash', () => {
    render(<Dental3DViewer patientId="p1" chartData={mockChartData} readOnly />)
    expect(screen.getByText('Interactive Dental Viewer')).toBeInTheDocument()
  })

  it('handles empty chart data gracefully', () => {
    render(<Dental3DViewer patientId="p1" chartData={[]} />)
    expect(screen.getByText('Interactive Dental Viewer')).toBeInTheDocument()
    // With empty data, all teeth are healthy → present count = 32/32
    expect(screen.getByText('32/32')).toBeInTheDocument()
  })

  it('shows condition stats from chart data', () => {
    render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    // Should show Missing count in overview
    expect(screen.getAllByText('Missing').length).toBeGreaterThanOrEqual(1)
  })

  it('renders card title for the viewer', () => {
    render(<Dental3DViewer patientId="p1" chartData={mockChartData} />)
    expect(screen.getByText('Interactive Dental Viewer')).toBeInTheDocument()
    // Verify overview section with stat counts
    expect(screen.getByText('Present Teeth')).toBeInTheDocument()
  })
})
