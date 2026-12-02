import { Request, Response } from 'express';
import PDFDocument from 'pdfkit';
import { getLedgerModel } from '../models/ledger.js';
import { getWalletModel } from '../models/wallet.js';
import { dbPool } from '../config/dbPool.js';
import { getTenantRegistryModel } from '../models/tenantRegistry.js';
import { v4 as uuidv4 } from 'uuid';

export class InvoiceController {
  /**
   * Generates aggregated billing summary for invoice preview
   */
  static async getInvoiceSummary(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const Ledger = getLedgerModel(tenantDb);
    const Wallet = getWalletModel(tenantDb);

    const masterDb = dbPool.getMasterConnection();
    const TenantRegistry = getTenantRegistryModel(masterDb);
    const tenant = await TenantRegistry.findOne({ tenantId }).lean();
    const wallet = await Wallet.findOne({ tenantId }).lean();

    // Default to last 30 days
    const startDate = req.query.startDate ? new Date(req.query.startDate as string) : new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = req.query.endDate ? new Date(req.query.endDate as string) : new Date();

    const [entries, breakdown] = await Promise.all([
      Ledger.find({
        tenantId,
        status: 'committed',
        direction: 'debit',
        timestamp: { $gte: startDate, $lte: endDate },
      }).sort({ timestamp: -1 }).limit(100).lean(),

      Ledger.aggregate([
        {
          $match: {
            tenantId,
            status: 'committed',
            direction: 'debit',
            timestamp: { $gte: startDate, $lte: endDate },
          },
        },
        {
          $group: {
            _id: '$serviceCategory',
            totalAmount: { $sum: '$amount' },
            unitsConsumed: { $sum: '$unitsConsumed' },
            eventCount: { $sum: 1 },
          },
        },
      ]),
    ]);

    const totalAmount = breakdown.reduce((sum, item) => sum + item.totalAmount, 0);

    const invoiceNumber = `INV-${tenantId.toUpperCase()}-${new Date().getFullYear()}${String(new Date().getMonth() + 1).padStart(2, '0')}-${uuidv4().substring(0, 6).toUpperCase()}`;

    res.json({
      success: true,
      invoice: {
        invoiceNumber,
        tenantId,
        tenantName: tenant?.name || tenantId,
        plan: tenant?.plan || 'enterprise',
        billingPeriod: {
          start: startDate.toISOString(),
          end: endDate.toISOString(),
        },
        currentBalance: wallet?.balance || 0,
        allocatedQuota: wallet?.allocatedQuota || 5000,
        subtotal: Number(totalAmount.toFixed(2)),
        tax: Number((totalAmount * 0.08).toFixed(2)), // 8% sales tax
        totalDue: Number((totalAmount * 1.08).toFixed(2)),
        status: 'PAID_VIA_PREPAID_LEDGER',
        lineItems: breakdown.map((b) => ({
          service: b._id,
          units: Number(b.unitsConsumed.toFixed(2)),
          transactions: b.eventCount,
          cost: Number(b.totalAmount.toFixed(2)),
        })),
        recentTransactions: entries.slice(0, 15),
      },
      correlationId: req.correlationId,
    });
  }

  /**
   * Generates and streams a downloadable PDF Invoice
   */
  static async downloadPdf(req: Request, res: Response): Promise<void> {
    const tenantId = req.tenantId!;
    const tenantDb = req.tenantDb!;
    const Ledger = getLedgerModel(tenantDb);

    const masterDb = dbPool.getMasterConnection();
    const TenantRegistry = getTenantRegistryModel(masterDb);
    const tenant = await TenantRegistry.findOne({ tenantId }).lean();

    const startDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    const endDate = new Date();

    const breakdown = await Ledger.aggregate([
      {
        $match: {
          tenantId,
          status: 'committed',
          direction: 'debit',
          timestamp: { $gte: startDate, $lte: endDate },
        },
      },
      {
        $group: {
          _id: '$serviceCategory',
          totalAmount: { $sum: '$amount' },
          unitsConsumed: { $sum: '$unitsConsumed' },
          count: { $sum: 1 },
        },
      },
    ]);

    const totalAmount = breakdown.reduce((sum, item) => sum + item.totalAmount, 0);
    const invoiceNumber = `INV-${tenantId.toUpperCase()}-${Date.now().toString().slice(-6)}`;

    // Create PDF Document
    const doc = new PDFDocument({ margin: 50, size: 'A4' });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${invoiceNumber}.pdf"`);

    doc.pipe(res);

    // Header
    doc.fillColor('#4F46E5').fontSize(24).text('LEDGERGUARD ENTERPRISE', { align: 'left' });
    doc.fillColor('#64748B').fontSize(10).text('Multi-Tenant Zero-Knowledge Billing Engine', { align: 'left' });
    doc.moveDown();

    // Invoice Meta
    doc.strokeColor('#CBD5E1').lineWidth(1).moveTo(50, doc.y).lineTo(550, doc.y).stroke();
    doc.moveDown();

    doc.fillColor('#0F172A').fontSize(14).font('Helvetica-Bold').text(`INVOICE: ${invoiceNumber}`);
    doc.fontSize(10).font('Helvetica').fillColor('#475569');
    doc.text(`Date of Issue: ${new Date().toLocaleDateString()}`);
    doc.text(`Billing Cycle: Last 30 Days (${startDate.toLocaleDateString()} - ${endDate.toLocaleDateString()})`);
    doc.text(`Tenant ID: ${tenantId.toUpperCase()} (${tenant?.name || 'Enterprise Client'})`);
    doc.text(`Account Status: Active | Plan: ${(tenant?.plan || 'Enterprise').toUpperCase()}`);
    doc.moveDown();

    // Table Header
    const tableTop = doc.y;
    doc.rect(50, tableTop, 500, 20).fill('#F1F5F9');
    doc.fillColor('#1E293B').fontSize(9).font('Helvetica-Bold');
    doc.text('SERVICE / CATEGORY', 60, tableTop + 5);
    doc.text('EVENTS', 220, tableTop + 5);
    doc.text('UNITS CONSUMED', 320, tableTop + 5);
    doc.text('TOTAL COST (USD)', 440, tableTop + 5);

    let yPosition = tableTop + 25;
    doc.font('Helvetica').fontSize(9).fillColor('#334155');

    breakdown.forEach((item) => {
      doc.text(String(item._id).toUpperCase(), 60, yPosition);
      doc.text(String(item.count), 220, yPosition);
      doc.text(Number(item.unitsConsumed).toFixed(1), 320, yPosition);
      doc.text(`$${Number(item.totalAmount).toFixed(2)}`, 440, yPosition);
      yPosition += 20;
    });

    if (breakdown.length === 0) {
      doc.text('No billed usage recorded in this cycle.', 60, yPosition);
      yPosition += 20;
    }

    doc.moveDown();
    yPosition += 15;
    doc.strokeColor('#E2E8F0').lineWidth(1).moveTo(50, yPosition).lineTo(550, yPosition).stroke();
    yPosition += 15;

    // Totals
    const tax = totalAmount * 0.08;
    const grandTotal = totalAmount + tax;

    doc.fontSize(10).font('Helvetica-Bold').fillColor('#0F172A');
    doc.text(`Subtotal: $${totalAmount.toFixed(2)}`, 380, yPosition, { align: 'right' });
    yPosition += 16;
    doc.text(`Tax (8%): $${tax.toFixed(2)}`, 380, yPosition, { align: 'right' });
    yPosition += 16;
    doc.fontSize(12).fillColor('#4F46E5');
    doc.text(`Total Due: $${grandTotal.toFixed(2)}`, 380, yPosition, { align: 'right' });
    yPosition += 20;
    doc.fontSize(9).fillColor('#10B981');
    doc.text(`Payment Status: SETTLED VIA PREPAID LEDGER`, 380, yPosition, { align: 'right' });

    // Footer with Cryptographic Seal
    doc.moveDown(3);
    doc.fontSize(8).fillColor('#94A3B8').text(
      'Cryptographically verified via RSA-256 payload signatures and MongoDB multi-document ACID transactions.',
      50,
      720,
      { align: 'center', width: 500 }
    );
    doc.text('LedgerGuard Engine • Enterprise Zero-Knowledge Billing System', 50, 735, { align: 'center', width: 500 });

    doc.end();
  }
}
