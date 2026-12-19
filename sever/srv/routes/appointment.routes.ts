import { Router } from 'express';
import { availability, appointmentError, bookingOptions, cancelAppointment, createAppointment, getMyAppointment, getServices, listMyAppointments, quoteAppointment } from '../controllers/appointment.controller';

const router = Router();
router.get('/services', getServices);
router.get('/options', bookingOptions);
router.get('/availability', availability);
router.post('/quote', quoteAppointment);
router.get('/my', listMyAppointments);
router.get('/:id', getMyAppointment);
router.post('/', createAppointment);
router.patch('/:id/cancel', cancelAppointment);
router.patch('/:id/status', (_req, res) => res.status(403).json({ success: false, message: 'Chỉ quản trị viên được cập nhật trạng thái lịch.', data: null, error: 'ADMIN_ONLY' }));
router.use(appointmentError);
export default router;
