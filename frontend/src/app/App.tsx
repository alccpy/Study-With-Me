import { Route, Routes } from 'react-router-dom';
import { RequireAuth } from '../components/AppShell';
import { ForgotPassword, Login, Register, ResetPassword, VerifyEmail } from '../pages/Auth';
import {
  Customization, Friends, Home, Productivity, Profile, Rewards, SoundStudio, Status, StudyRoom, TypingArena,
} from '../pages/Sections';

export default function App() {
  return (
    <Routes>
      <Route path="/login" element={<Login />} />
      <Route path="/register" element={<Register />} />
      <Route path="/forgot-password" element={<ForgotPassword />} />
      <Route path="/reset-password" element={<ResetPassword />} />
      <Route path="/verify-email" element={<VerifyEmail />} />
      <Route element={<RequireAuth />}>
        <Route index element={<Home />} />
        <Route path="room" element={<StudyRoom />} />
        <Route path="productivity" element={<Productivity />} />
        <Route path="typing" element={<TypingArena />} />
        <Route path="sound" element={<SoundStudio />} />
        <Route path="friends" element={<Friends />} />
        <Route path="rewards" element={<Rewards />} />
        <Route path="customization" element={<Customization />} />
        <Route path="profile" element={<Profile />} />
        <Route path="status" element={<Status />} />
        <Route path="*" element={<Home />} />
      </Route>
    </Routes>
  );
}
