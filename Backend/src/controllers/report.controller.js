// src/controllers/report.controller.js

import prisma from '../utils/prisma.js'
import PDFDocument from 'pdfkit'

// ==========================================
// COLORS & CONSTANTS
// ==========================================

const COLORS = {
  dark: '#0F172A',
  green: '#059669',
  blue: '#2563EB',
  orange: '#D97706',
  red: '#DC2626',
  purple: '#7C3AED',
  text: '#1E293B',
  muted: '#64748B',
  light: '#F1F5F9',
  border: '#E2E8F0',
  white: '#FFFFFF',
}

const PAGE_WIDTH = 595.28
const PAGE_HEIGHT = 841.89

const LEFT = 40
const RIGHT = 555
const CONTENT_WIDTH = RIGHT - LEFT

const CONTENT_START = 140
const CONTENT_BOTTOM = 790

const monthNames = [
  'January', 'February', 'March', 'April',
  'May', 'June', 'July', 'August',
  'September', 'October', 'November', 'December',
]

// ==========================================
// GENERAL HELPERS
// ==========================================

const money = (amount = 0) => {
  return `PKR ${Number(amount || 0).toLocaleString('en-PK')}`
}

const formatDate = (date) => {
  if (!date) return '-'

  return new Date(date).toLocaleDateString('en-PK', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  })
}

const truncateText = (value, maxLength = 22) => {
  const text = String(value ?? '-')

  if (text.length <= maxLength) return text

  return `${text.substring(0, maxLength - 3)}...`
}

const getPeriod = (req) => {
  const month = req.query.month
    ? Number(req.query.month)
    : null

  const year = req.query.year
    ? Number(req.query.year)
    : null

  if (
    month !== null &&
    (!Number.isInteger(month) || month < 1 || month > 12)
  ) {
    throw new Error('Invalid month.')
  }

  if (
    year !== null &&
    (!Number.isInteger(year) || year < 2000 || year > 2100)
  ) {
    throw new Error('Invalid year.')
  }

  if (month !== null && year === null) {
    throw new Error('Year is required when selecting a month.')
  }

  if (month !== null && year !== null) {
    return {
      type: 'month',
      month,
      year,
      start: new Date(year, month - 1, 1),
      end: new Date(year, month, 1),
      label: `${monthNames[month - 1]} ${year}`,
    }
  }

  if (year !== null) {
    return {
      type: 'year',
      year,
      start: new Date(year, 0, 1),
      end: new Date(year + 1, 0, 1),
      label: `Year ${year}`,
    }
  }

  return {
    type: 'overall',
    label: 'Overall Report',
  }
}

const inPeriod = (date, period) => {
  if (!date) return false

  if (period.type === 'overall') {
    return true
  }

  const value = new Date(date)

  return value >= period.start && value < period.end
}

const getStatusCount = (bookings, status) => {
  return bookings.filter(
    booking => booking.status === status
  ).length
}

const getSuccessfulPayments = (payments) => {
  return payments.filter(
    payment => payment.paymentStatus === 'SUCCESS'
  )
}

const getRevenue = (payments) => {
  return getSuccessfulPayments(payments).reduce(
    (total, payment) => {
      return total + Number(payment.amount || 0)
    },
    0
  )
}

// ==========================================
// PDF HEADER
// ==========================================

const drawHeader = (doc, periodLabel, ground) => {
  // Header background
  doc.rect(0, 0, PAGE_WIDTH, 115)
    .fill(COLORS.dark)

  // Brand
  doc.fillColor(COLORS.white)
    .font('Helvetica-Bold')
    .fontSize(24)
    .text('MAIDAAN', 40, 25, {
      lineBreak: false,
    })

  doc.fillColor('#A7F3D0')
    .font('Helvetica-Bold')
    .fontSize(15)
    .text('GROUND PERFORMANCE REPORT', 40, 60, {
      lineBreak: false,
    })

  doc.fillColor('#CBD5E1')
    .font('Helvetica')
    .fontSize(10)
    .text(periodLabel, 40, 88, {
      lineBreak: false,
    })

  // Ground information on right
  doc.fillColor(COLORS.white)
    .font('Helvetica-Bold')
    .fontSize(10)
    .text(
      truncateText(ground.name || 'Ground', 25),
      385,
      30,
      {
        width: 170,
        align: 'right',
        lineBreak: false,
      }
    )

  doc.fillColor('#CBD5E1')
    .font('Helvetica')
    .fontSize(9)
    .text(
      truncateText(ground.city || ground.location || '', 30),
      385,
      48,
      {
        width: 170,
        align: 'right',
        lineBreak: false,
      }
    )

  doc.fillColor('#FFFFFF')
    .font('Helvetica')
    .fontSize(9)
    .text(
      `Generated: ${formatDate(new Date())}`,
      385,
      88,
      {
        width: 170,
        align: 'right',
        lineBreak: false,
      }
    )
}

// ==========================================
// PAGE MANAGEMENT
// ==========================================

const createPageManager = (doc, period, ground) => {
  let currentY = CONTENT_START

  const newPage = () => {
    doc.addPage({
      size: 'A4',
      margin: 40,
    })

    drawHeader(doc, period.label, ground)

    currentY = CONTENT_START
  }

  const ensureSpace = (requiredHeight) => {
    if (currentY + requiredHeight > CONTENT_BOTTOM) {
      newPage()
    }

    return currentY
  }

  const getY = () => currentY

  const setY = (value) => {
    currentY = value
  }

  const moveY = (amount) => {
    currentY += amount
  }

  return {
    ensureSpace,
    newPage,
    getY,
    setY,
    moveY,
  }
}

// ==========================================
// SECTION TITLE
// ==========================================

const drawSectionTitle = (doc, title, y) => {
  doc.fillColor(COLORS.dark)
    .font('Helvetica-Bold')
    .fontSize(13)
    .text(title, LEFT, y, {
      lineBreak: false,
    })

  doc.moveTo(LEFT, y + 21)
    .lineTo(RIGHT, y + 21)
    .strokeColor(COLORS.border)
    .lineWidth(1)
    .stroke()
}

// ==========================================
// GROUND INFORMATION
// ==========================================

const drawGroundInformation = (
  doc,
  page,
  ground
) => {
  const rows = [
    ['Ground Name', ground.name || '-'],
    ['Sport', ground.sportType || '-'],
    ['Location', ground.location || '-'],
    ['City', ground.city || '-'],
    ['Ground Owner', ground.owner?.name || '-'],
    ['Owner Email', ground.owner?.email || '-'],
  ]

  const sectionHeight = 30 + rows.length * 19

  page.ensureSpace(sectionHeight)

  let y = page.getY()

  drawSectionTitle(doc, 'Ground Information', y)

  y += 34

  rows.forEach(([label, value]) => {
    doc.fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(9)
      .text(label, LEFT, y, {
        width: 105,
        lineBreak: false,
      })

    doc.fillColor(COLORS.text)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(String(value), 150, y, {
        width: 395,
        lineBreak: false,
      })

    y += 19
  })

  page.setY(y + 12)
}

// ==========================================
// KPI CARDS
// ==========================================

const drawKpiCard = (
  doc,
  x,
  y,
  width,
  label,
  value,
  color
) => {
  doc.roundedRect(x, y, width, 68, 8)
    .fill(COLORS.light)

  doc.roundedRect(x, y, 5, 68, 3)
    .fill(color)

  doc.fillColor(COLORS.muted)
    .font('Helvetica-Bold')
    .fontSize(8)
    .text(label, x + 12, y + 13, {
      width: width - 20,
      lineBreak: false,
    })

  doc.fillColor(COLORS.dark)
    .font('Helvetica-Bold')
    .fontSize(15)
    .text(value, x + 12, y + 34, {
      width: width - 20,
      lineBreak: false,
    })
}

const drawPerformanceOverview = (
  doc,
  page,
  bookings,
  revenue,
  bookingStatus
) => {
  const sectionHeight = 100

  page.ensureSpace(sectionHeight)

  let y = page.getY()

  drawSectionTitle(doc, 'Performance Overview', y)

  y += 32

  const gap = 10
  const cardWidth = (CONTENT_WIDTH - gap * 3) / 4

  drawKpiCard(
    doc,
    LEFT,
    y,
    cardWidth,
    'TOTAL BOOKINGS',
    String(bookings.length),
    COLORS.blue
  )

  drawKpiCard(
    doc,
    LEFT + cardWidth + gap,
    y,
    cardWidth,
    'REVENUE',
    money(revenue),
    COLORS.green
  )

  drawKpiCard(
    doc,
    LEFT + (cardWidth + gap) * 2,
    y,
    cardWidth,
    'COMPLETED',
    String(bookingStatus.completed),
    COLORS.purple
  )

  drawKpiCard(
    doc,
    LEFT + (cardWidth + gap) * 3,
    y,
    cardWidth,
    'PENDING',
    String(bookingStatus.pending),
    COLORS.orange
  )

  page.setY(y + 82)
}

// ==========================================
// COMPACT STATUS SECTION
// ==========================================

const drawSummaryRows = (
  doc,
  page,
  title,
  rows
) => {
  const sectionHeight = 35 + rows.length * 23

  page.ensureSpace(sectionHeight)

  let y = page.getY()

  drawSectionTitle(doc, title, y)

  y += 32

  rows.forEach((row, index) => {
    const rowY = y

    if (index % 2 === 0) {
      doc.rect(LEFT, rowY - 4, CONTENT_WIDTH, 21)
        .fill('#F8FAFC')
    }

    // Status indicator
    doc.circle(LEFT + 9, rowY + 5, 3)
      .fill(row.color || COLORS.blue)

    doc.fillColor(COLORS.text)
      .font('Helvetica')
      .fontSize(9)
      .text(row.label, LEFT + 20, rowY, {
        lineBreak: false,
      })

    doc.fillColor(COLORS.dark)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(String(row.value), RIGHT - 45, rowY, {
        width: 35,
        align: 'right',
        lineBreak: false,
      })

    y += 23
  })

  page.setY(y + 12)
}

// ==========================================
// FINANCIAL SUMMARY
// ==========================================

const drawFinancialSummary = (
  doc,
  page,
  rows
) => {
  const sectionHeight = 35 + rows.length * 25

  page.ensureSpace(sectionHeight)

  let y = page.getY()

  drawSectionTitle(doc, 'Financial Summary', y)

  y += 32

  rows.forEach(([label, value], index) => {
    if (index % 2 === 0) {
      doc.rect(LEFT, y - 4, CONTENT_WIDTH, 23)
        .fill(COLORS.light)
    }

    doc.fillColor(COLORS.text)
      .font('Helvetica')
      .fontSize(9)
      .text(label, LEFT + 10, y, {
        lineBreak: false,
      })

    doc.fillColor(COLORS.dark)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(value, 350, y, {
        width: 190,
        align: 'right',
        lineBreak: false,
      })

    y += 25
  })

  page.setY(y + 12)
}

// ==========================================
// PAYMENT METHODS
// ==========================================

const drawPaymentMethods = (
  doc,
  page,
  paymentMethods
) => {
  const entries = Object.entries(paymentMethods)

  const sectionHeight = 45 + Math.max(entries.length, 1) * 25

  page.ensureSpace(sectionHeight)

  let y = page.getY()

  drawSectionTitle(doc, 'Payment Methods', y)

  y += 32

  if (!entries.length) {
    doc.fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(9)
      .text(
        'No successful payments recorded during this period.',
        LEFT,
        y,
        {
          lineBreak: false,
        }
      )

    page.setY(y + 35)
    return
  }

  entries.forEach(([method, amount], index) => {
    if (index % 2 === 0) {
      doc.rect(LEFT, y - 4, CONTENT_WIDTH, 23)
        .fill('#F8FAFC')
    }

    doc.fillColor(COLORS.text)
      .font('Helvetica')
      .fontSize(9)
      .text(method, LEFT + 10, y, {
        lineBreak: false,
      })

    doc.fillColor(COLORS.dark)
      .font('Helvetica-Bold')
      .fontSize(9)
      .text(money(amount), 350, y, {
        width: 190,
        align: 'right',
        lineBreak: false,
      })

    y += 25
  })

  page.setY(y + 12)
}

// ==========================================
// BOOKING TABLE
// ==========================================

const TABLE_COLUMNS = [
  { label: 'Customer', width: 115 },
  { label: 'Date', width: 75 },
  { label: 'Time', width: 80 },
  { label: 'Amount', width: 80 },
  { label: 'Status', width: 80 },
  { label: 'Payment', width: 85 },
]

const drawBookingTableHeader = (doc, y) => {
  doc.roundedRect(
    LEFT,
    y,
    CONTENT_WIDTH,
    27,
    4
  ).fill(COLORS.dark)

  let x = LEFT

  TABLE_COLUMNS.forEach(column => {
    doc.fillColor(COLORS.white)
      .font('Helvetica-Bold')
      .fontSize(8)
      .text(
        column.label,
        x + 5,
        y + 9,
        {
          width: column.width - 10,
          lineBreak: false,
        }
      )

    x += column.width
  })

  return y + 27
}

const drawBookingRow = (
  doc,
  booking,
  y,
  index
) => {
  const rowHeight = 32

  if (index % 2 === 0) {
    doc.rect(
      LEFT,
      y,
      CONTENT_WIDTH,
      rowHeight
    ).fill('#F8FAFC')
  }

  const values = [
    truncateText(booking.user?.name || 'Unknown', 18),
    formatDate(booking.bookingDate),
    `${booking.startTime || '-'}-${booking.endTime || '-'}`,
    money(booking.totalPrice),
    booking.status || '-',
    booking.payment?.paymentStatus || 'N/A',
  ]

  let x = LEFT

  TABLE_COLUMNS.forEach((column, columnIndex) => {
    const value = values[columnIndex]

    doc.fillColor(COLORS.text)
      .font('Helvetica')
      .fontSize(7.5)
      .text(
        String(value),
        x + 5,
        y + 10,
        {
          width: column.width - 10,
          lineBreak: false,
        }
      )

    x += column.width
  })

  doc.moveTo(LEFT, y + rowHeight)
    .lineTo(RIGHT, y + rowHeight)
    .strokeColor(COLORS.border)
    .lineWidth(0.5)
    .stroke()

  return y + rowHeight
}

const drawBookingDetails = (
  doc,
  page,
  bookings,
  period,
  ground
) => {
  // Make sure the section title and table header fit together.
  page.ensureSpace(70)

  let y = page.getY()

  drawSectionTitle(doc, 'Booking Details', y)

  y += 32

  if (!bookings.length) {
    doc.roundedRect(
      LEFT,
      y,
      CONTENT_WIDTH,
      55,
      7
    ).fill('#F8FAFC')

    doc.fillColor(COLORS.muted)
      .font('Helvetica')
      .fontSize(10)
      .text(
        'No bookings found for this report period.',
        LEFT,
        y + 21,
        {
          width: CONTENT_WIDTH,
          align: 'center',
          lineBreak: false,
        }
      )

    page.setY(y + 70)
    return
  }

  y = drawBookingTableHeader(doc, y)

  const sortedBookings = [...bookings].sort(
    (a, b) =>
      new Date(b.bookingDate) - new Date(a.bookingDate)
  )

  sortedBookings.forEach((booking, index) => {
    const rowHeight = 32

    // Start a new page only when this row cannot fit.
    if (y + rowHeight > CONTENT_BOTTOM) {
      doc.addPage({
        size: 'A4',
        margin: 40,
      })

      drawHeader(doc, period.label, ground)

      y = CONTENT_START

      doc.fillColor(COLORS.dark)
        .font('Helvetica-Bold')
        .fontSize(11)
        .text(
          'Booking Details (Continued)',
          LEFT,
          y,
          {
            lineBreak: false,
          }
        )

      y += 25

      y = drawBookingTableHeader(doc, y)
    }

    y = drawBookingRow(
      doc,
      booking,
      y,
      index
    )
  })

  page.setY(y + 15)
}

// ==========================================
// MAIN REPORT GENERATOR
// ==========================================

const generateGroundReport = async (
  req,
  res,
  isAdminReport
) => {
  try {
    // --------------------------
    // Selected reporting period
    // --------------------------

    const period = getPeriod(req)

    const groundId = req.params.groundId

    // --------------------------
    // Get ground
    // --------------------------

    const ground = await prisma.ground.findUnique({
      where: {
        id: groundId,
      },
      include: {
        owner: {
          select: {
            name: true,
            email: true,
          },
        },
      },
    })

    if (!ground) {
      return res.status(404).json({
        message: 'Ground not found.',
      })
    }

    // --------------------------
    // Owner authorization
    // --------------------------

    if (
      !isAdminReport &&
      ground.ownerId !== req.user.id
    ) {
      return res.status(403).json({
        message: 'You are not authorized to access this report.',
      })
    }

    // --------------------------
    // Fetch bookings
    // --------------------------

    const allBookings = await prisma.booking.findMany({
      where: {
        groundId,
      },
      include: {
        user: {
          select: {
            name: true,
          },
        },
        payment: true,
      },
      orderBy: {
        bookingDate: 'desc',
      },
    })

    // Filter using booking date
    const bookings = allBookings.filter(
      booking => inPeriod(booking.bookingDate, period)
    )

    // --------------------------
    // Payment calculations
    // --------------------------

    // Payments are associated with the selected bookings.
    const payments = bookings
      .map(booking => booking.payment)
      .filter(Boolean)

    const successfulPayments =
      getSuccessfulPayments(payments)

    const pendingPayments = payments.filter(
      payment => payment.paymentStatus === 'PENDING'
    )

    const failedPayments = payments.filter(
      payment => payment.paymentStatus === 'FAILED'
    )

    const refundedPayments = payments.filter(
      payment => payment.paymentStatus === 'REFUNDED'
    )

    const revenue = getRevenue(payments)

    const refundedAmount = refundedPayments.reduce(
      (total, payment) => {
        return total + Number(payment.amount || 0)
      },
      0
    )

    // --------------------------
    // Booking status
    // --------------------------

    const bookingStatus = {
      pending: getStatusCount(bookings, 'PENDING'),
      confirmed: getStatusCount(bookings, 'CONFIRMED'),
      completed: getStatusCount(bookings, 'COMPLETED'),
      cancelled: getStatusCount(bookings, 'CANCELLED'),
    }

    // --------------------------
    // Payment methods
    // --------------------------

    const paymentMethods = {}

    successfulPayments.forEach(payment => {
      const method = payment.method || 'Other'

      paymentMethods[method] =
        (paymentMethods[method] || 0) +
        Number(payment.amount || 0)
    })

    // ======================================
    // CREATE PDF
    // ======================================

    const doc = new PDFDocument({
      size: 'A4',
      margins: {
        top: 40,
        bottom: 40,
        left: 40,
        right: 40,
      },
      bufferPages: false,
      autoFirstPage: true,
    })

    const periodFileLabel =
      period.type === 'overall'
        ? 'Overall'
        : period.type === 'year'
          ? `Year-${period.year}`
          : `${period.year}-${String(period.month).padStart(2, '0')}`

    const filename =
      `Maidan-${periodFileLabel}-Ground-Report-${groundId}.pdf`

    res.setHeader(
      'Content-Type',
      'application/pdf'
    )

    res.setHeader(
      'Content-Disposition',
      `attachment; filename="${filename}"`
    )

    res.setHeader(
      'Cache-Control',
      'no-store'
    )

    doc.pipe(res)

    // ======================================
    // PAGE 1 - MAIN REPORT
    // ======================================

    drawHeader(doc, period.label, ground)

    const page = createPageManager(
      doc,
      period,
      ground
    )

    // Ground information
    drawGroundInformation(
      doc,
      page,
      ground
    )

    // Performance overview
    drawPerformanceOverview(
      doc,
      page,
      bookings,
      revenue,
      bookingStatus
    )

    // Booking status
    drawSummaryRows(
      doc,
      page,
      'Booking Status',
      [
        {
          label: 'Confirmed',
          value: bookingStatus.confirmed,
          color: COLORS.blue,
        },
        {
          label: 'Completed',
          value: bookingStatus.completed,
          color: COLORS.green,
        },
        {
          label: 'Pending',
          value: bookingStatus.pending,
          color: COLORS.orange,
        },
        {
          label: 'Cancelled',
          value: bookingStatus.cancelled,
          color: COLORS.red,
        },
      ]
    )

    // Payment status
    drawSummaryRows(
      doc,
      page,
      'Payment Summary',
      [
        {
          label: 'Successful Payments',
          value: successfulPayments.length,
          color: COLORS.green,
        },
        {
          label: 'Pending Payments',
          value: pendingPayments.length,
          color: COLORS.orange,
        },
        {
          label: 'Failed Payments',
          value: failedPayments.length,
          color: COLORS.red,
        },
        {
          label: 'Refunded Payments',
          value: refundedPayments.length,
          color: COLORS.purple,
        },
      ]
    )

    // Financial summary
    drawFinancialSummary(
      doc,
      page,
      [
        [
          'Revenue Collected',
          money(revenue),
        ],
        [
          'Refunded Amount',
          money(refundedAmount),
        ],
        [
          'Successful Transactions',
          String(successfulPayments.length),
        ],
        [
          'Pending Transactions',
          String(pendingPayments.length),
        ],
        [
          'Failed Transactions',
          String(failedPayments.length),
        ],
        [
          'Refunded Transactions',
          String(refundedPayments.length),
        ],
      ]
    )

    // Payment methods
    drawPaymentMethods(
      doc,
      page,
      paymentMethods
    )

    // Booking details
    drawBookingDetails(
      doc,
      page,
      bookings,
      period,
      ground
    )

    // ======================================
    // FINISH PDF
    // ======================================

    // No footer loop, no graph pages,
    // and no unnecessary blank pages.
    doc.end()

  } catch (error) {
    console.error(
      'REPORT GENERATION ERROR:',
      error
    )

    if (!res.headersSent) {
      return res.status(500).json({
        message:
          error.message || 'Failed to generate report.',
      })
    }

    res.end()
  }
}

// ==========================================
// EXPORTS
// ==========================================

export const downloadOwnerGroundReport = (
  req,
  res
) => {
  return generateGroundReport(req, res, false)
}

export const downloadAdminGroundReport = (
  req,
  res
) => {
  return generateGroundReport(req, res, true)
}