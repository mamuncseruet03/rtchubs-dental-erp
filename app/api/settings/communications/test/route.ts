import { NextRequest, NextResponse } from 'next/server'
import { requireAuthAndRole } from '@/lib/api-helpers'
import { smsService } from '@/lib/services/sms.service'
import { emailService } from '@/lib/services/email.service'
import { logger } from '@/lib/logger'
import { translateError } from '@/lib/i18n/api-messages'

// POST - Test SMS or email connection
export async function POST(request: NextRequest) {
  const { error, hospitalId } = await requireAuthAndRole(['ADMIN'])
  if (error || !hospitalId) {
    return (
      error || NextResponse.json({ error: await translateError('Unauthorized') }, { status: 401 })
    )
  }

  try {
    const body = await request.json()
    const { type, testData } = body

    if (!type) {
      return NextResponse.json({ error: await translateError('Type is required') }, { status: 400 })
    }

    if (type !== 'sms' && type !== 'email') {
      return NextResponse.json(
        { error: await translateError("Type must be 'sms' or 'email'") },
        { status: 400 }
      )
    }

    // Test SMS connection
    if (type === 'sms') {
      if (!testData?.phone) {
        return NextResponse.json(
          { error: await translateError('Phone number is required for SMS test') },
          { status: 400 }
        )
      }

      try {
        // Initialize SMS service with current settings
        await smsService.initialize(hospitalId)

        // Send test SMS
        const testMessage =
          testData.message ||
          'This is a test message from Dental ERP by RTC Hubs. Your SMS gateway is configured correctly.'

        await smsService.sendSMS({
          hospitalId,
          phone: testData.phone,
          message: testMessage,
        })

        return NextResponse.json({
          success: true,
          message: 'Test SMS sent successfully',
          details: `SMS sent to ${testData.phone}`,
        })
      } catch (error: any) {
        logger.error({ err: error }, 'SMS test failed:')
        return NextResponse.json(
          {
            success: false,
            error: await translateError('Failed to send test SMS'),
            details: error.message,
          },
          { status: 400 }
        )
      }
    }

    // Test Email connection
    if (type === 'email') {
      if (!testData?.email) {
        return NextResponse.json(
          { error: await translateError('Email address is required for email test') },
          { status: 400 }
        )
      }

      try {
        // Initialize email service with current settings
        await emailService.initialize(hospitalId)

        // Send test email
        const testSubject = testData.subject || 'Test Email from Dental ERP by RTC Hubs'

        const testBody =
          testData.body ||
          `
          <div style="font-family: Arial, sans-serif; padding: 20px; color: #1f2a44; background: #eef5fb; border-top: 4px solid #65a9d8;">
            <h2 style="color: #293f9b;">Email Configuration Test</h2>
            <p>Hello,</p>
            <p>This is a test email from Dental ERP by RTC Hubs.</p>
            <p>If you're receiving this email, your SMTP settings are configured correctly.</p>
            <hr style="margin: 20px 0; border: none; border-top: 1px solid #8bbce0;">
            <p style="color: #5b6785; font-size: 12px;">
              Sent from Dental Hospital Management System<br>
              Dental ERP by RTC Hubs
            </p>
          </div>
        `

        await emailService.sendEmail({
          hospitalId,
          to: testData.email,
          subject: testSubject,
          body: testBody,
        })

        return NextResponse.json({
          success: true,
          message: 'Test email sent successfully',
          details: `Email sent to ${testData.email}`,
        })
      } catch (error: any) {
        logger.error({ err: error }, 'Email test failed:')
        return NextResponse.json(
          {
            success: false,
            error: await translateError('Failed to send test email'),
            details: error.message,
          },
          { status: 400 }
        )
      }
    }

    return NextResponse.json({ error: await translateError('Invalid request') }, { status: 400 })
  } catch (error: any) {
    logger.error({ err: error }, 'Error testing communication settings:')
    return NextResponse.json(
      {
        success: false,
        error: await translateError('Failed to test communication settings'),
        details: error.message,
      },
      { status: 500 }
    )
  }
}
