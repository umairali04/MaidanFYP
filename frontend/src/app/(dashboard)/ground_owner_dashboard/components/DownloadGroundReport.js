'use client'

import { useState } from 'react'

const getCookieValue = (name) => {
  if (typeof document === 'undefined') return ''

  const match = document.cookie.match(
    new RegExp('(^| )' + name + '=([^;]+)')
  )

  return match ? decodeURIComponent(match[2]) : ''
}

const getToken = () =>
  getCookieValue('token') ||
  (typeof localStorage !== 'undefined' ? localStorage.getItem('token') : null)

export default function DownloadGroundReport({ groundId }) {
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  const [reportType, setReportType] = useState('overall')
  const [month, setMonth] = useState('')
  const [year, setYear] = useState(new Date().getFullYear())

  const downloadReport = async () => {
    setLoading(true)
    setError('')

    try {
      const token = getToken()

      if (!token) {
        throw new Error('Authentication token not found. Please login again.')
      }

      let url = `${process.env.NEXT_PUBLIC_API_URL}/api/owner/grounds/${groundId}/report`

      const params = new URLSearchParams()

      if (reportType === 'year') {
        params.append('year', year)
      }

      if (reportType === 'month') {
        params.append('month', month)
        params.append('year', year)
      }

      if (params.toString()) {
        url += `?${params.toString()}`
      }

      const response = await fetch(url, {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${token}`,
        },
      })

      if (!response.ok) {
        let message = 'Failed to generate report.'

        try {
          const data = await response.json()
          message = data.message || message
        } catch {}

        throw new Error(message)
      }

      const blob = await response.blob()
      const blobUrl = window.URL.createObjectURL(blob)

      const link = document.createElement('a')
      link.href = blobUrl

      const reportName =
        reportType === 'overall'
          ? 'Overall'
          : reportType === 'year'
            ? `Year-${year}`
            : `${year}-${String(month).padStart(2, '0')}`

      link.download = `Maidaan-${reportName}-Ground-Report-${groundId}.pdf`

      document.body.appendChild(link)
      link.click()
      link.remove()

      setTimeout(() => {
        window.URL.revokeObjectURL(blobUrl)
      }, 1000)

    } catch (err) {
      console.error('REPORT DOWNLOAD ERROR:', err)
      setError(err.message || 'Unable to download report.')
    } finally {
      setLoading(false)
    }
  }

  const currentYear = new Date().getFullYear()

  const years = Array.from(
    { length: 7 },
    (_, i) => currentYear - i
  )

  return (
    <div className="flex flex-col gap-2 min-w-[180px]">

      {/* Report Type */}
      <select
        value={reportType}
        onChange={(e) => {
          setReportType(e.target.value)
          setError('')
        }}
        className="border border-gray-300 rounded-lg px-3 py-2 text-xs text-gray-700 bg-white"
      >
        <option value="overall">Overall Report</option>
        <option value="year">Year-wise Report</option>
        <option value="month">Month-wise Report</option>
      </select>

      {/* Year Selection */}
      {(reportType === 'year' || reportType === 'month') && (
        <select
          value={year}
          onChange={(e) => setYear(Number(e.target.value))}
          className="border border-gray-300 rounded-lg px-3 py-2 text-xs text-gray-700 bg-white"
        >
          {years.map((y) => (
            <option key={y} value={y}>
              {y}
            </option>
          ))}
        </select>
      )}

      {/* Month Selection */}
      {reportType === 'month' && (
        <select
          value={month}
          onChange={(e) => setMonth(e.target.value)}
          className="border border-gray-300 rounded-lg px-3 py-2 text-xs text-gray-700 bg-white"
        >
          <option value="">Select Month</option>
          <option value="1">January</option>
          <option value="2">February</option>
          <option value="3">March</option>
          <option value="4">April</option>
          <option value="5">May</option>
          <option value="6">June</option>
          <option value="7">July</option>
          <option value="8">August</option>
          <option value="9">September</option>
          <option value="10">October</option>
          <option value="11">November</option>
          <option value="12">December</option>
        </select>
      )}

      {/* Download Button */}
      <button
        onClick={downloadReport}
        disabled={loading || (reportType === 'month' && !month)}
        className="
          px-4 py-2
          rounded-lg
          bg-emerald-600
          hover:bg-emerald-700
          disabled:bg-gray-400
          text-white
          text-xs
          font-bold
          transition-colors
          whitespace-nowrap
        "
      >
        {loading ? 'Generating Report...' : 'Download PDF Report'}
      </button>

      {error && (
        <p className="text-red-600 text-xs max-w-[200px]">
          {error}
        </p>
      )}
    </div>
  )
}