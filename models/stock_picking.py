from odoo import _, api, models
from odoo.tools.float_utils import float_compare


class StockPicking(models.Model):
    _inherit = "stock.picking"

    def action_open_camera_scanner(self):
        self.ensure_one()
        return {
            "type": "ir.actions.client",
            "tag": "stock_picking_camera_scanner",
            "name": _("Barcode Scanner"),
            "context": {
                "active_id": self.id,
                "active_model": "stock.picking",
                "auto_start_scanner": True,
            },
        }

    def _get_scanner_payload(self):
        self.ensure_one()
        moves = self.move_ids_without_package.filtered(lambda move: move.state != "cancel")
        return {
            "picking": {
                "id": self.id,
                "name": self.name,
                "origin": self.origin or "",
                "partner_name": self.partner_id.display_name or "",
                "scheduled_date": str(self.scheduled_date or ""),
                "state": self.state,
                "source_location": self.location_id.display_name or "",
                "destination_location": self.location_dest_id.display_name or "",
            },
            "lines": [self._prepare_scanner_line(move) for move in moves],
        }

    def _prepare_scanner_line(self, move):
        remaining_qty = max(move.product_uom_qty - move.quantity, 0)
        return {
            "id": move.id,
            "product_id": move.product_id.id,
            "product_name": move.product_id.display_name,
            "product_barcode": move.product_id.barcode or "",
            "demand_qty": move.product_uom_qty,
            "done_qty": move.quantity,
            "remaining_qty": remaining_qty,
            "uom_name": move.product_uom.display_name or "",
            "source_location": move.location_id.display_name or "",
            "destination_location": move.location_dest_id.display_name or "",
            "is_done": float_compare(
                move.quantity,
                move.product_uom_qty,
                precision_rounding=move.product_uom.rounding,
            ) >= 0,
        }

    @api.model
    def get_picking_scan_payload(self, picking_id=None):
        picking = self.browse(picking_id).exists()
        if not picking:
            return {
                "found": False,
                "message": _("Could not find the current delivery order."),
            }
        payload = picking._get_scanner_payload()
        payload.update({
            "found": True,
            "message": _("Ready to scan product barcodes for this delivery order."),
        })
        return payload

    @api.model
    def scan_product_barcode(self, picking_id=None, barcode_value=None):
        picking = self.browse(picking_id).exists()
        barcode_value = (barcode_value or "").strip()
        if not picking:
            return {
                "success": False,
                "message": _("Could not find the current delivery order."),
            }
        if not barcode_value:
            payload = picking._get_scanner_payload()
            payload.update({
                "success": False,
                "message": _("Please scan or enter a product barcode."),
                "scanned_barcode": "",
                "matched_line_id": False,
            })
            return payload

        moves = picking.move_ids_without_package.filtered(lambda move: move.state != "cancel")
        barcode_moves = moves.filtered(lambda move: move.product_id.barcode == barcode_value)
        if not barcode_moves:
            payload = picking._get_scanner_payload()
            payload.update({
                "success": False,
                "message": _('Barcode "%s" is not part of this delivery order.') % barcode_value,
                "scanned_barcode": barcode_value,
                "matched_line_id": False,
            })
            return payload

        available_moves = barcode_moves.filtered(
            lambda move: float_compare(
                move.quantity,
                move.product_uom_qty,
                precision_rounding=move.product_uom.rounding,
            ) < 0
        )
        if not available_moves:
            payload = picking._get_scanner_payload()
            payload.update({
                "success": False,
                "message": _('The product with barcode "%s" has already been fully picked.') % barcode_value,
                "scanned_barcode": barcode_value,
                "matched_line_id": barcode_moves[0].id,
            })
            return payload

        move = available_moves.sorted(key=lambda m: (m.sequence, m.id))[0]
        remaining_qty = max(move.product_uom_qty - move.quantity, 0)
        qty_increment = min(1.0, remaining_qty)
        move._set_quantity_done(move.quantity + qty_increment)

        payload = picking._get_scanner_payload()
        payload.update({
            "success": True,
            "message": _('%(product)s: added %(qty)s %(uom)s to picked quantity.') % {
                "product": move.product_id.display_name,
                "qty": qty_increment,
                "uom": move.product_uom.display_name or "",
            },
            "scanned_barcode": barcode_value,
            "matched_line_id": move.id,
        })
        return payload
