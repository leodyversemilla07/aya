import { Module } from '@nestjs/common';
import { RolesGuard } from '../auth/roles.guard';
import { AlertController } from './alert.controller';
import { AlertService } from './alert.service';
import { AlertAdminController } from './alert-admin.controller';
import { AlertScannerService } from './alert-scanner.service';
import { AlertWorkerService } from './alert-worker.service';
import { EscalationService } from './escalation.service';
import { EscalationAdminController } from './escalation-admin.controller';
import { EscalationAdminService } from './escalation-admin.service';
import { WebhookDeliveryService } from './webhook-delivery.service';

@Module({
  controllers: [AlertAdminController, AlertController, EscalationAdminController],
  providers: [
    AlertScannerService,
    EscalationService,
    EscalationAdminService,
    AlertService,
    AlertWorkerService,
    WebhookDeliveryService,
    RolesGuard,
  ],
  exports: [
    AlertScannerService,
    EscalationService,
    AlertService,
    AlertWorkerService,
    WebhookDeliveryService,
  ],
})
export class AlertsModule {}
