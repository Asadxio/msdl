import React, { useEffect, useMemo, useState } from "react";
import {
  View, Text, StyleSheet, ScrollView, TouchableOpacity, TextInput, Alert, Linking, ActivityIndicator, KeyboardAvoidingView, Platform, Modal, Image as RNImage,
} from "react-native";
import { Image } from "expo-image";
import * as Clipboard from "expo-clipboard";
import * as ImagePicker from "expo-image-picker";
import * as ImageManipulator from "expo-image-manipulator";
import { WebView } from "react-native-webview";
import { useLocalSearchParams, useRouter } from "expo-router";
import { goBackOrReplace } from "@/lib/navigation";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { Ionicons } from "@expo/vector-icons";
import { collection, doc, getDoc, getDocs, onSnapshot, orderBy, query, where, addDoc, updateDoc, setDoc, serverTimestamp } from "firebase/firestore";
import { httpsCallable } from "firebase/functions";
import { getDownloadURL, ref as storageRef, uploadBytes } from "firebase/storage";
import { COLORS, RADIUS, SHADOWS, SPACING, TYPOGRAPHY } from "@/constants/theme";
import { useDesignTokens } from "@/theme/designSystem";
import { PaymentStepIndicator } from "@/components/payment/PaymentStepIndicator";
import { PaymentStepConfigure } from "@/components/payment/PaymentStepConfigure";
import { PaymentStepReview } from "@/components/payment/PaymentStepReview";
import { PaymentStepGateway } from "@/components/payment/PaymentStepGateway";
import { PaymentStepSuccess } from "@/components/payment/PaymentStepSuccess";
import { BankAccountDetailsCard } from "@/components/payment/BankAccountDetailsCard";
import { useAuth } from "@/context/AuthContext";
import { hasSuperAdminAuthority } from "@/lib/founderPolicy";
import { useActiveOrganization, DEFAULT_ORGANIZATION_ID, DEFAULT_ORGANIZATION_NAME } from "@/lib/tenantContext";
import { useData } from "@/context/DataContext";
import { db, auth, storage, functions } from "@/lib/firebase";
import { normalizeFirebaseError } from "@/lib/errors";
import { logFirestoreFailure } from "@/lib/firestoreDebug";
import { createRazorpayOrder, verifyRazorpayPayment, enrollInFreeCourse } from "@/lib/razorpayFunctions";
import { IslamicReceiptModal } from "@/components/IslamicReceiptModal";
import { StudentFeeDueCard } from "@/components/dashboard/StudentFeeDueCard";
import type { FeeReceiptData } from "@/lib/receiptGenerator";
import { extractUtrFromClipboardText, formatMonthlyDueDateLabel, isDonationPayment, normalizePaymentAmountInr } from "@/lib/paymentAmount";
import { generateQrSvgDataUri } from "@/lib/qrGenerator";
import { SUFFAH_SUPPORT_EMAIL } from "@/lib/links";
import { triggerLightHaptic, triggerSuccessHaptic } from "@/lib/motion";
import { useToast } from "@/components/ui/ToastProvider";

type PaymentDomain = "academic_fee" | "donation";
type AcademicFeeType = "course_fee" | "admission_fee";
type DonationType = "sadqah" | "zakat" | "fitrah" | "langar" | "donation_other";

interface PaymentHistoryItem {
  id: string;
  payment_domain?: PaymentDomain;
  payment_type?: string;
  type?: string;
  course_id?: string;
  course_name?: string;
  amount: number;
  state?: string;
  status?: string;
  provider_order_id?: string;
  provider_payment_id?: string;
  created_at?: any;
}

export default function PaymentFlowScreen() {
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const { colors } = useDesignTokens();
  const { showToast } = useToast();
  const params = useLocalSearchParams<{ courseId?: string; domain?: string }>();
  const { user, profile, customClaims, authLoading } = useAuth();
  const isSuperAdmin = hasSuperAdminAuthority({
    emailVerified: user?.emailVerified,
    customClaims,
    profileRole: profile?.role,
    profileStatus: profile?.status,
  });
  const isAdmin = profile?.role === "admin" || profile?.role === "super_admin";
  const { activeOrg, activeOrgId, loading: orgLoading } = useActiveOrganization();
  const { courses } = useData();
  const isOrgLoaded = !authLoading && !orgLoading && Boolean(activeOrg?.id);
  const effectiveOrgId = isOrgLoaded
    ? activeOrg!.id
    : (String(profile?.organization_id || activeOrgId || "").trim());
  const isMslbOrg = isOrgLoaded && effectiveOrgId === "mslb-main";
  const resolvedOrgUpi = !isOrgLoaded
    ? ""
    : isMslbOrg
      ? (typeof activeOrg?.upi_id === "string" && activeOrg.upi_id.trim() ? activeOrg.upi_id.trim() : "madrasatussalikat@icici")
      : (typeof activeOrg?.upi_id === "string" ? activeOrg.upi_id.trim() : "");
  const upiLoading = !isOrgLoaded;
  const orgDonationUrl = typeof activeOrg?.donation_url === "string" ? activeOrg.donation_url.trim() : "";
  const hasDonationUrl = orgDonationUrl.length > 0;

  // Admin Fee Management State
  const [adminFeeInput, setAdminFeeInput] = useState("");
  const [adminDonationNote, setAdminDonationNote] = useState("");
  const [savingAdminSettings, setSavingAdminSettings] = useState(false);
  const [adminSaveMessage, setAdminSaveMessage] = useState("");

  // Domain Switcher
  const [activeDomain, setActiveDomain] = useState<PaymentDomain>(
    params.domain === "donation" ? "donation" : "academic_fee"
  );

  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);
  const [currentPaymentId, setCurrentPaymentId] = useState("");

  // Academic Fee state
  const [academicType, setAcademicType] = useState<AcademicFeeType>("course_fee");
  const [selectedCourseId, setSelectedCourseId] = useState(String(params.courseId || "").trim());
  const [freeEnrolling, setFreeEnrolling] = useState(false);

  // Donation state
  const [donationType, setDonationType] = useState<DonationType>("sadqah");
  const [donationAmount, setDonationAmount] = useState("1000");
  const [donorNote, setDonorNote] = useState("");

  const [feesAmount, setFeesAmount] = useState(() =>
    isMslbOrg ? 500 : Number((activeOrg as any)?.standard_fee ?? (activeOrg as any)?.monthly_fee ?? 0)
  );
  const [error, setError] = useState("");
  const [openingPayment, setOpeningPayment] = useState(false);
  const [paymentHistory, setPaymentHistory] = useState<PaymentHistoryItem[]>([]);
  const [historyTab, setHistoryTab] = useState<"all" | "academic_fee" | "donation">("all");
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [waitingTimeout, setWaitingTimeout] = useState(false);

  // Receipt Modal
  const [selectedReceipt, setSelectedReceipt] = useState<FeeReceiptData | null>(null);
  const [receiptModalVisible, setReceiptModalVisible] = useState(false);

  // Razorpay Checkout Modal (1-Click Instant Payment)
  const [checkoutModalVisible, setCheckoutModalVisible] = useState(false);
  const [checkoutData, setCheckoutData] = useState<{
    orderId: string;
    paymentDocId: string;
    amount: number;
    currency: string;
    keyId: string;
    paymentDomain?: PaymentDomain;
    paymentType?: string;
  } | null>(null);
  const [verifyingPayment, setVerifyingPayment] = useState(false);

  const [concessionLoading, setConcessionLoading] = useState(false);

  // Direct 1-Tap UPI States & Handlers
  const [directUpiModalVisible, setDirectUpiModalVisible] = useState(false);
  const [directUpiVpa, setDirectUpiVpa] = useState(resolvedOrgUpi);
  const [directUpiUtr, setDirectUpiUtr] = useState("");
  const [directUpiProofUri, setDirectUpiProofUri] = useState<string | null>(null);
  const [directUpiPasted, setDirectUpiPasted] = useState(false);
  const [directUpiSubmitting, setDirectUpiSubmitting] = useState(false);
  const [upiCopied, setUpiCopied] = useState(false);
  const [copiedBankAcc, setCopiedBankAcc] = useState(false);
  const [copiedIfsc, setCopiedIfsc] = useState(false);
  const [activeUpiRef, setActiveUpiRef] = useState("");
  const [directUpiAmountOverride, setDirectUpiAmountOverride] = useState<number | null>(null);
  const [directUpiPurposeOverride, setDirectUpiPurposeOverride] = useState<string | null>(null);

  const hasUpiConfigured = isOrgLoaded && directUpiVpa.trim().length > 0;
  const hasBankConfigured = isOrgLoaded && Boolean(
    activeOrg?.account_number?.trim() && (activeOrg?.bank_name?.trim() || activeOrg?.ifsc_code?.trim())
  );
  const hasManualPayMethod = hasUpiConfigured || hasBankConfigured;

  useEffect(() => {
    setDirectUpiVpa(resolvedOrgUpi);
  }, [resolvedOrgUpi]);

  const getPaymentSettings = async () => {
    if (!isOrgLoaded) {
      return { fee: 0, donationUrl: "", vpa: "", donationContent: "" };
    }
    const orgAny = activeOrg as any;
    const donationUrl = typeof activeOrg?.donation_url === "string" ? activeOrg.donation_url.trim() : "";
    if (!isMslbOrg) {
      const fee = Number(orgAny?.standard_fee ?? orgAny?.monthly_fee ?? 0);
      const vpa = typeof activeOrg?.upi_id === "string" ? activeOrg.upi_id.trim() : "";
      const donationContent = typeof orgAny?.donation_content === "string" ? orgAny.donation_content : "";
      return { fee: Number.isFinite(fee) ? fee : 0, donationUrl, vpa, donationContent };
    }
    const globalSnap = await getDoc(doc(db, "app_settings", "global"));
    const platformSnap = await getDoc(doc(db, "app_settings", "platform"));
    const merged = {
      ...(platformSnap.exists() ? (platformSnap.data() as Record<string, unknown>) : {}),
      ...(globalSnap.exists() ? (globalSnap.data() as Record<string, unknown>) : {}),
    };
    const fee = Number(merged.fees_amount || 500);
    const vpa = String(activeOrg?.upi_id || merged.upi_id || merged.upi_vpa || "madrasatussalikat@icici").trim();
    const donationContent = String(merged.donation_content || "");
    return { fee, donationUrl, vpa, donationContent };
  };

  const handleSaveAdminFeeSettings = async () => {
    if (!isAdmin) return;
    const val = Number(adminFeeInput);
    if (!Number.isFinite(val) || val < 0) {
      Alert.alert("Invalid Fee", "Fee amount must be 0 or greater.");
      return;
    }
    setSavingAdminSettings(true);
    setAdminSaveMessage("");
    try {
      if (isMslbOrg && isSuperAdmin) {
        await setDoc(doc(db, "app_settings", "platform"), {
          fees_amount: val,
          donation_content: adminDonationNote,
          updated_at: serverTimestamp(),
        }, { merge: true });
      }
      if (activeOrg?.id) {
        const updateOrgSettings = httpsCallable(functions, "updateOrganizationSettings");
        await updateOrgSettings({
          organization_id: activeOrg.id,
          standard_fee: val,
          monthly_fee: val,
          donation_content: adminDonationNote.trim(),
        });
      }
      setFeesAmount(val);
      setAdminSaveMessage("Fee settings saved successfully!");
      showToast({ type: 'success', message: 'Fee and donation appeal note saved.' });
    } catch (e: any) {
      Alert.alert("Save Failed", e?.message || "Could not save fee settings.");
    } finally {
      setSavingAdminSettings(false);
    }
  };

  const handleOpenDirectUpiModal = async (overrideAmount?: number, overridePurpose?: string) => {
    if (!user?.uid) {
      setError("Please sign in to make a payment.");
      return;
    }
    if (!isOrgLoaded) {
      Alert.alert("Please Wait", "Loading your madrasa payment details...");
      return;
    }
    if (activeOrg?.direct_upi_enabled === false) {
      const msg = "Direct UPI / Bank transfer is currently disabled by your madrasa administrator.";
      setError(msg);
      Alert.alert("Payment Method", msg);
      return;
    }
    if (!hasManualPayMethod) {
      const msg = "Your madrasa has not added a UPI ID or Bank details yet";
      setError(msg);
      Alert.alert("Payment Not Configured", msg);
      return;
    }
    const orgSlug = (activeOrg?.slug || 'CAMPUS').toUpperCase().slice(0, 6);
    const ref = orgSlug + Date.now().toString(36).toUpperCase() + Math.floor(Math.random() * 1000);
    const amountToPay = typeof overrideAmount === 'number' && overrideAmount > 0 ? overrideAmount : currentTotalAmount;
    setDirectUpiAmountOverride(typeof overrideAmount === 'number' ? amountToPay : null);
    setDirectUpiPurposeOverride(overridePurpose ?? null);
    setActiveUpiRef(ref);
    setDirectUpiUtr("");
    setDirectUpiProofUri(null);
    setDirectUpiPasted(false);
    setUpiCopied(false);
    setDirectUpiModalVisible(true);

    if (!hasUpiConfigured) {
      return;
    }

    // Try auto-triggering the native Android UPI intent chooser immediately
    const orgName = activeOrg?.upi_name || activeOrg?.name || DEFAULT_ORGANIZATION_NAME;
    const note = overridePurpose
      || (activeDomain === "academic_fee"
        ? `Fee: ${selectedCourse?.name || "Course Fee"}`
        : `Donation: ${donationType.toUpperCase()}`);
    const upiUrl = `upi://pay?pa=${encodeURIComponent(directUpiVpa)}&pn=${encodeURIComponent(orgName)}&am=${amountToPay}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(ref)}`;

    try {
      const canOpen = await Linking.canOpenURL(upiUrl);
      if (canOpen) {
        await Linking.openURL(upiUrl);
      }
    } catch {
      // If auto-open is delayed or no default set, modal remains visible for 1-tap app selection
    }
  };

  const launchSpecificUpiApp = async (
    appType: "universal" | "phonepe" | "gpay" | "paytm",
    overrideAmount?: number,
    overridePurpose?: string,
  ) => {
    if (!isOrgLoaded) {
      Alert.alert("Please Wait", "Loading your madrasa payment details...");
      return;
    }
    if (activeOrg?.direct_upi_enabled === false) {
      const msg = "Direct UPI / Bank transfer is currently disabled by your madrasa administrator.";
      setError(msg);
      Alert.alert("Payment Method", msg);
      return;
    }
    if (!hasManualPayMethod) {
      const msg = "Your madrasa has not added a UPI ID or Bank details yet";
      setError(msg);
      Alert.alert("Payment Not Configured", msg);
      return;
    }
    const orgName = activeOrg?.upi_name || activeOrg?.name || DEFAULT_ORGANIZATION_NAME;
    const amountToPay = typeof overrideAmount === 'number' && overrideAmount > 0
      ? overrideAmount
      : (directUpiAmountOverride ?? currentTotalAmount);
    const note = overridePurpose
      || directUpiPurposeOverride
      || (activeDomain === "academic_fee"
        ? `Fee: ${selectedCourse?.name || "Course Fee"}`
        : `Donation: ${donationType.toUpperCase()}`);
    const orgSlug = (activeOrg?.slug || 'CAMPUS').toUpperCase().slice(0, 6);
    const ref = activeUpiRef || (orgSlug + Date.now().toString(36).toUpperCase());

    let targetUrl = `upi://pay?pa=${encodeURIComponent(directUpiVpa)}&pn=${encodeURIComponent(orgName)}&am=${amountToPay}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(ref)}`;

    if (appType === "phonepe") {
      targetUrl = `phonepe://upi/pay?pa=${encodeURIComponent(directUpiVpa)}&pn=${encodeURIComponent(orgName)}&am=${amountToPay}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(ref)}`;
    } else if (appType === "gpay") {
      targetUrl = `tez://upi/pay?pa=${encodeURIComponent(directUpiVpa)}&pn=${encodeURIComponent(orgName)}&am=${amountToPay}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(ref)}`;
    } else if (appType === "paytm") {
      targetUrl = `paytmmp://pay?pa=${encodeURIComponent(directUpiVpa)}&pn=${encodeURIComponent(orgName)}&am=${amountToPay}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(ref)}`;
    }

    try {
      const supported = await Linking.canOpenURL(targetUrl);
      if (supported) {
        await Linking.openURL(targetUrl);
      } else {
        // Fallback to universal upi://
        const universalUrl = `upi://pay?pa=${encodeURIComponent(directUpiVpa)}&pn=${encodeURIComponent(orgName)}&am=${amountToPay}&cu=INR&tn=${encodeURIComponent(note)}&tr=${encodeURIComponent(ref)}`;
        await Linking.openURL(universalUrl);
      }
    } catch {
      Alert.alert(
        "Open UPI App",
        `Could not directly launch the selected app. Please copy the Madrasa UPI ID (${directUpiVpa}) and pay inside your UPI app, or scan the QR Code below.`,
        [{ text: "OK" }]
      );
    }
  };

  const handleCopyUpiId = async () => {
    try {
      await Clipboard.setStringAsync(directUpiVpa);
      setUpiCopied(true);
      setTimeout(() => setUpiCopied(false), 3000);
      showToast({ type: 'success', message: `UPI ID copied: ${directUpiVpa}` });
    } catch {
      Alert.alert("Madrasa UPI ID", directUpiVpa);
    }
  };

  const handlePasteUtr = async () => {
    try {
      const clipText = await Clipboard.getStringAsync();
      const extracted = extractUtrFromClipboardText(clipText);
      if (!extracted) {
        Alert.alert("Nothing to Paste", "Clipboard mein koi UTR ya Reference number nahi mila.");
        return;
      }
      setDirectUpiUtr(extracted);
      setDirectUpiPasted(true);
      triggerLightHaptic();
      setTimeout(() => setDirectUpiPasted(false), 2500);
    } catch {
      Alert.alert("Clipboard Error", "Could not read clipboard. Please enter the UTR manually.");
    }
  };

  const handlePickPaymentProof = async () => {
    try {
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ["images"],
        quality: 0.85,
        allowsEditing: false,
      });
      if (result.canceled || !result.assets || result.assets.length === 0) return;

      let chosenUri = result.assets[0].uri;
      try {
        const compressed = await ImageManipulator.manipulateAsync(
          chosenUri,
          [{ resize: { width: 1200 } }],
          { compress: 0.78, format: ImageManipulator.SaveFormat.JPEG }
        );
        chosenUri = compressed.uri;
      } catch {
        // Use original URI if resize fails
      }
      setDirectUpiProofUri(chosenUri);
      triggerLightHaptic();
    } catch {
      Alert.alert("Photo Picker Error", "Could not open photo picker to select payment screenshot.");
    }
  };

  const handleSubmitDirectUpiPayment = async () => {
    if (!user?.uid) {
      Alert.alert("Sign In Required", "Please sign in to submit your payment reference.");
      return;
    }
    const trimmedUtr = directUpiUtr.trim();
    if (!trimmedUtr || trimmedUtr.length < 6) {
      Alert.alert("Invalid Reference", "Please enter a valid 6+ digit UPI UTR / Bank IMPS-NEFT Reference Number from your receipt.");
      return;
    }

    setDirectUpiSubmitting(true);
    try {
      const orgId = effectiveOrgId;
      const courseName = activeDomain === "academic_fee" ? (selectedCourse?.name || "Selected Course") : null;
      const orgSlug = (activeOrg?.slug || 'CAMPUS').toUpperCase().slice(0, 6);
      const ref = activeUpiRef || (orgSlug + Date.now().toString(36).toUpperCase());

      let proofUrl: string | undefined;
      if (directUpiProofUri) {
        try {
          const response = await fetch(directUpiProofUri);
          const blob = await response.blob();
          const safeFileName = `upi_proof_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`;
          const fileRef = storageRef(storage, `organizations/${orgId}/payment_proofs/${user.uid}/${safeFileName}`);
          await uploadBytes(fileRef, blob, { contentType: "image/jpeg" });
          proofUrl = await getDownloadURL(fileRef);
        } catch (uploadErr) {
          console.warn("[Payment] Screenshot proof upload failed:", uploadErr);
          Alert.alert(
            "Screenshot Upload Failed",
            "Could not attach your payment screenshot. Please check your connection and retry, or remove the screenshot and submit with UTR only."
          );
          setDirectUpiSubmitting(false);
          return;
        }
      }

      const amountToSave = directUpiAmountOverride ?? currentTotalAmount;
      // Attempt 1: Direct atomic submission with state: "submitted"
      try {
        await addDoc(collection(db, "payments"), {
          user_id: user.uid,
          user_name: profile?.name || user.displayName || "Student",
          amount: Math.round(amountToSave * 100), // paise
          amount_rupees: amountToSave,
          amount_unit: "paise",
          currency: "INR",
          state: "submitted",
          status: "submitted",
          provider: "razorpay", // Required invariant in firestore.rules
          provider_order_id: ref,
          transaction_ref: trimmedUtr,
          ...(proofUrl ? { proof_url: proofUrl } : {}),
          payment_domain: activeDomain,
          payment_type: directUpiPurposeOverride ? "monthly_fee" : (activeDomain === "academic_fee" ? academicType : donationType),
          course_id: activeDomain === "academic_fee" ? selectedCourseId : null,
          course_name: directUpiPurposeOverride || courseName,
          organization_id: orgId,
          review_mode: "manual",
          source: hasUpiConfigured ? "direct_upi_intent" : "direct_bank_transfer",
          created_at: serverTimestamp(),
          submitted_at: serverTimestamp(),
          created_at_ms: Date.now(),
        });
      } catch (atomicErr) {
        // Fallback: 2-step compliant submission (pending -> submitted)
        const pendingDoc = await addDoc(collection(db, "payments"), {
          user_id: user.uid,
          user_name: profile?.name || user.displayName || "Student",
          amount: Math.round(amountToSave * 100), // paise
          amount_rupees: amountToSave,
          amount_unit: "paise",
          currency: "INR",
          state: "pending",
          status: "pending",
          provider: "razorpay",
          provider_order_id: ref,
          payment_domain: activeDomain,
          payment_type: directUpiPurposeOverride ? "monthly_fee" : (activeDomain === "academic_fee" ? academicType : donationType),
          course_id: activeDomain === "academic_fee" ? selectedCourseId : null,
          course_name: directUpiPurposeOverride || courseName,
          organization_id: orgId,
          review_mode: "manual",
          source: hasUpiConfigured ? "direct_upi_intent" : "direct_bank_transfer",
          created_at: serverTimestamp(),
          created_at_ms: Date.now(),
        });

        await updateDoc(doc(db, "payments", pendingDoc.id), {
          transaction_ref: trimmedUtr,
          payment_ref: trimmedUtr,
          ...(proofUrl ? { proof_url: proofUrl } : {}),
          state: "submitted",
          status: "submitted",
          submitted_at: serverTimestamp(),
        });
      }

      setDirectUpiModalVisible(false);
      setDirectUpiUtr("");
      setDirectUpiProofUri(null);
      triggerSuccessHaptic();
      await loadHistory();

      Alert.alert(
        "Alhamdulillah! Payment Reference Submitted",
        `Your UPI payment reference (${trimmedUtr}) has been recorded. Our academic board will verify your transaction against bank records and activate your course access shortly.`,
        [
          {
            text: "View Payment History",
            onPress: () => {
              setStep(1);
            },
          },
          {
            text: "Done",
            style: "cancel",
          },
        ]
      );
    } catch (err: any) {
      logFirestoreFailure(
        { collection: "payments", operation: "add", query: "submit direct upi reference", role: profile?.role, status: profile?.status },
        err
      );
      Alert.alert("Submission Error", normalizeFirebaseError(err, "Failed to submit UPI reference. Please try again or contact admissions."));
    } finally {
      setDirectUpiSubmitting(false);
    }
  };

  const handleScholarshipConcessionRequest = async () => {
    if (!user?.uid || !selectedCourseId) return;
    setConcessionLoading(true);
    try {
      const orgId = effectiveOrgId || DEFAULT_ORGANIZATION_ID;
      await addDoc(collection(db, "admission_inquiries"), {
        student_name: profile?.name || user.displayName || "Student",
        whatsapp_number: profile?.phone && profile.phone.length >= 7 ? profile.phone : "9999999999",
        course_id: selectedCourseId,
        course_name: selectedCourse?.name || "Selected Course",
        organization_id: orgId,
        notes: `Institutional Fee Concession & Scholarship Request. Academic Fee: ₹${payableAcademicAmount}. Student email: ${user.email || ""}`,
        created_at: serverTimestamp(),
      });
      Alert.alert(
        "Application Received",
        "Mubarak! Your fee concession and admission inquiry has been submitted to the Madrasa Academic Board. Our administration will contact you shortly.",
        [{ text: "Back to Courses", onPress: () => router.replace("/(tabs)/courses") }]
      );
    } catch (err: any) {
      logFirestoreFailure(
        { collection: "admission_inquiries", operation: "add", query: "concession application", role: profile?.role, status: profile?.status },
        err
      );
      const contactEmail = activeOrg?.email || SUFFAH_SUPPORT_EMAIL;
      Alert.alert(
        "Submission Notice",
        activeOrg?.email
          ? `Please contact the Admissions Desk directly via ${contactEmail}.`
          : `Please contact ${activeOrg?.name || "your madrasa"} administration directly (Support: ${contactEmail}).`
      );
    } finally {
      setConcessionLoading(false);
    }
  };

  const handleContactAdmissions = () => {
    const email = activeOrg?.email || SUFFAH_SUPPORT_EMAIL;
    const subject = encodeURIComponent(`Admission & Course Fee Inquiry: ${selectedCourse?.name || "Academic Course"}`);
    const body = encodeURIComponent(
      `Assalamu Alaikum,\n\nI am inquiring regarding admission and tuition for ${selectedCourse?.name || "the course"}.\n\nStudent Name: ${profile?.name || user?.displayName || ""}\nStudent Email: ${user?.email || ""}`
    );
    Linking.openURL(`mailto:${email}?subject=${subject}&body=${body}`).catch(() => {
      Alert.alert("Admissions Desk", `Please email ${email} for admission guidance.`);
    });
  };

  const onProceedToDonationWeb = async () => {
    const { donationUrl } = await getPaymentSettings();
    const targetUrl = donationUrl.trim();
    if (!targetUrl) {
      Alert.alert("Unavailable", "This institution has not configured an external donation page. You can donate via Direct UPI instead.");
      return;
    }
    try {
      await Linking.openURL(targetUrl);
    } catch {
      Alert.alert("Donation Portal", `Please visit the institution donation page in your browser: ${targetUrl}`);
    }
  };

  const loadHistory = async () => {
    if (!user?.uid) return;
    try {
      setLoadingHistory(true);
      const paymentsSnap = await getDocs(
        query(
          collection(db, "payments"),
          where("user_id", "==", user.uid),
          orderBy("created_at", "desc")
        )
      );
      const items: PaymentHistoryItem[] = paymentsSnap.docs.map((d) => ({
        id: d.id,
        ...(d.data() as any),
      }));
      setPaymentHistory(items);
    } catch (err) {
      logFirestoreFailure(
        { collection: "payments", operation: "get", query: `user_id == ${user?.uid}`, role: profile?.role, status: profile?.status },
        err
      );
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    const load = async () => {
      try {
        if (!isOrgLoaded) {
          setDirectUpiVpa("");
          await loadHistory();
          return;
        }
        const { fee, vpa, donationContent } = await getPaymentSettings();
        setFeesAmount(fee);
        setAdminFeeInput(String(fee));
        setAdminDonationNote(donationContent || "");
        setDirectUpiVpa(vpa);
        await loadHistory();
      } catch (err) {
        logFirestoreFailure(
          { collection: isMslbOrg ? "app_settings/platform" : `organizations/${effectiveOrgId}`, operation: "get", query: "load payment settings", role: profile?.role, status: profile?.status },
          err
        );
      }
    };
    load().catch(() => {});
  }, [user?.uid, isOrgLoaded, effectiveOrgId, activeOrg?.upi_id, isMslbOrg]);

  const selectedCourse = useMemo(
    () => courses.find((course) => course.id === selectedCourseId) || null,
    [courses, selectedCourseId]
  );

  useEffect(() => {
    if (params.courseId) {
      setSelectedCourseId(String(params.courseId).trim());
    } else if (!selectedCourseId && courses.length > 0) {
      setSelectedCourseId(courses[0].id);
    }
  }, [courses, params.courseId, selectedCourseId]);

  // Compute calculated amounts
  const orgStandardFee = Number((activeOrg as any)?.standard_fee ?? (activeOrg as any)?.monthly_fee ?? 0);
  const monthlyFeeVal = isMslbOrg
    ? ((activeOrg as any)?.monthly_fee || 500)
    : (Number((activeOrg as any)?.monthly_fee ?? orgStandardFee) || 0);
  const courseFeeVal = selectedCourse?.course_fee !== undefined
    ? selectedCourse.course_fee
    : (isMslbOrg ? (feesAmount || 500) : (feesAmount || orgStandardFee || 0));
  const admissionFeeVal = selectedCourse?.admission_fee ?? (isMslbOrg ? 100 : 0);
  const isFreeCourse = selectedCourse?.course_fee === 0;

  const payableAcademicAmount = useMemo(() => {
    if (isFreeCourse) return 0;
    if (academicType === "admission_fee") return admissionFeeVal;
    return courseFeeVal;
  }, [isFreeCourse, academicType, admissionFeeVal, courseFeeVal]);

  const payableDonationAmount = useMemo(() => {
    const val = Number(donationAmount || 0);
    return isNaN(val) ? 0 : val;
  }, [donationAmount]);

  const currentTotalAmount = activeDomain === "academic_fee" ? payableAcademicAmount : payableDonationAmount;

  // Realtime payment status reconciliation
  useEffect(() => {
    if (!currentPaymentId || step !== 3) return;

    setWaitingTimeout(false);
    const timeoutTimer = setTimeout(() => {
      setWaitingTimeout(true);
    }, 45000);

    const unsubscribe = onSnapshot(
      doc(db, "payments", currentPaymentId),
      (snap) => {
        if (!snap.exists()) return;
        const data = snap.data() as any;
        const st = String(data.state ?? data.status ?? "pending");

        if (st === "succeeded") {
          clearTimeout(timeoutTimer);
          setStep(4);
          loadHistory().catch(() => {});
        } else if (["failed", "rejected", "cancelled", "expired"].includes(st)) {
          clearTimeout(timeoutTimer);
          setError(`Payment ${st}. Please try again.`);
          setStep(2);
        }
      },
      (err) => {
        logFirestoreFailure(
          { collection: "payments", operation: "get", path: `payments/${currentPaymentId}`, query: "onSnapshot payment reconciliation", role: profile?.role, status: profile?.status },
          err
        );
      }
    );

    return () => {
      clearTimeout(timeoutTimer);
      unsubscribe();
    };
  }, [currentPaymentId, step]);

  const onContinueToReview = () => {
    setError("");
    if (activeDomain === "academic_fee") {
      if (!selectedCourseId) {
        setError("Please select the course this fee payment is for.");
        return;
      }
      if (isFreeCourse) {
        handleFreeCourseEnrollment();
        return;
      }
      if (upiLoading) {
        setError("Loading your madrasa payment settings...");
        return;
      }
      if (!hasManualPayMethod && !isMslbOrg) {
        setError("Your madrasa has not added a UPI ID or Bank details yet");
        return;
      }
      if (payableAcademicAmount <= 0) {
        setError("Invalid course fee amount.");
        return;
      }
    } else {
      if (upiLoading) {
        setError("Loading your madrasa payment settings...");
        return;
      }
      if (activeOrg?.direct_upi_enabled === false) {
        const msg = "Direct UPI / Bank transfer is currently disabled by your madrasa administrator.";
        setError(msg);
        Alert.alert("Payment Method", msg);
        return;
      }
      if (!hasManualPayMethod) {
        setError("Your madrasa has not added a UPI ID or Bank details yet");
        return;
      }
      if (payableDonationAmount < 10) {
        setError("Minimum donation amount is ₹10.");
        return;
      }
      if (payableDonationAmount > 500000) {
        setError("Maximum single online donation amount is ₹5,00,000.");
        return;
      }
    }
    setStep(2);
  };

  const handleFreeCourseEnrollment = async () => {
    if (!selectedCourseId) return;
    setFreeEnrolling(true);
    setError("");
    try {
      const res = await enrollInFreeCourse({ courseId: selectedCourseId });
      if (res?.success) {
        Alert.alert(
          "Enrollment Successful!",
          `Mubarak! You have been successfully enrolled in ${selectedCourse?.name || "this free course"}.`,
          [{ text: "Go to Courses", onPress: () => router.replace("/(tabs)/courses") }]
        );
      }
    } catch (err: any) {
      setError(normalizeFirebaseError(err, "Failed to complete free enrollment."));
    } finally {
      setFreeEnrolling(false);
    }
  };

  const onInitiateRazorpayPayment = async () => {
    if (!user?.uid) {
      setError("Please sign in to make a payment.");
      return;
    }
    if (!isMslbOrg || activeOrg?.razorpay_enabled === false) {
      const msg = "Razorpay Gateway is currently disabled for this organization. Please use 1-Tap Direct UPI Apps.";
      setError(msg);
      Alert.alert("Payment Method", msg);
      return;
    }
    setError("");
    setOpeningPayment(true);
    try {
      const isDonation = activeDomain === "donation";
      const orderPayload: any = {
        paymentDomain: activeDomain,
        paymentType: isDonation ? donationType : academicType,
        currency: "INR",
      };
      if (isDonation) {
        orderPayload.donationAmountInr = payableDonationAmount;
      } else {
        orderPayload.courseId = selectedCourseId;
      }

      const orderData = await createRazorpayOrder(orderPayload);
      setCurrentPaymentId(orderData.paymentDocId);
      setCheckoutData(orderData);
      setCheckoutModalVisible(true);
      setStep(3);
    } catch (err: any) {
      const msg = normalizeFirebaseError(err, "Failed to initiate payment gateway.");
      setError(msg);
      Alert.alert("Payment Notice", msg);
    } finally {
      setOpeningPayment(false);
    }
  };

  const checkoutHtml = useMemo(() => {
    if (!checkoutData) return "";
    const { keyId, orderId, amount: orderAmt, currency } = checkoutData;
    const isDonation = activeDomain === "donation";
    const title = isDonation
      ? `Madrasa Donation: ${donationType.toUpperCase()}`
      : `Academic Fee: ${selectedCourse?.name || "Course Fee"}`;
    const studentName = profile?.name || user?.displayName || "Student / Donor";
    const studentEmail = profile?.email || user?.email || "";
    const studentPhone = profile?.phone || "";

    return `<!DOCTYPE html>
<html>
  <head>
    <meta name="viewport" content="width=device-width, initial-scale=1.0, maximum-scale=1.0, user-scalable=no">
    <style>
      body, html { margin: 0; padding: 0; height: 100%; width: 100%; background-color: #F7F5EF; font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif; display: flex; align-items: center; justify-content: center; }
      .loader { text-align: center; color: #71817B; }
      .spinner { width: 36px; height: 36px; border: 3px solid #E7E4DA; border-top: 3px solid #075B49; border-radius: 50%; animation: spin 1s linear infinite; margin: 0 auto 12px; }
      @keyframes spin { 0% { transform: rotate(0deg); } 100% { transform: rotate(360deg); } }
    </style>
    <script src="https://checkout.razorpay.com/v1/checkout.js"></script>
  </head>
  <body>
    <div class="loader">
      <div class="spinner"></div>
      <p style="font-size: 15px; font-weight: 500;">Securing Razorpay Gateway...</p>
    </div>
    <script>
      function launchCheckout() {
        var options = {
          "key": ${JSON.stringify(String(keyId || ""))},
          "amount": ${Number(orderAmt) || 0},
          "currency": ${JSON.stringify(String(currency || "INR"))},
          "name": ${JSON.stringify(String(activeOrg?.name || DEFAULT_ORGANIZATION_NAME))},
          "description": ${JSON.stringify(String(title || ""))},
          "order_id": ${JSON.stringify(String(orderId || ""))},
          "prefill": {
            "name": ${JSON.stringify(String(studentName || ""))},
            "email": ${JSON.stringify(String(studentEmail || ""))},
            "contact": ${JSON.stringify(String(studentPhone || ""))}
          },
          "theme": {
            "color": "#075B49"
          },
          "handler": function (response) {
            if (window.ReactNativeWebView) {
              window.ReactNativeWebView.postMessage(JSON.stringify({
                event: "PAYMENT_SUCCESS",
                payment_id: response.razorpay_payment_id,
                order_id: response.razorpay_order_id,
                signature: response.razorpay_signature
              }));
            }
          },
          "modal": {
            "ondismiss": function () {
              if (window.ReactNativeWebView) {
                window.ReactNativeWebView.postMessage(JSON.stringify({ event: "MODAL_CLOSED" }));
              }
            }
          }
        };
        var rzp = new Razorpay(options);
        rzp.on("payment.failed", function (response) {
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(JSON.stringify({
              event: "PAYMENT_FAILED",
              error: response.error
            }));
          }
        });
        rzp.open();
      }
      window.onload = function () {
        setTimeout(launchCheckout, 400);
      };
    </script>
  </body>
</html>`;
  }, [checkoutData, activeDomain, donationType, selectedCourse, profile, user]);

  // Open receipt modal from history item
  const openReceiptModal = (item: PaymentHistoryItem) => {
    const isDonation = isDonationPayment(item);
    const cDoc = courses.find((c) => c.id === item.course_id);
    const dateStr = item.created_at?.toDate ? item.created_at.toDate().toLocaleDateString("en-IN") : "Today";

    const rData: FeeReceiptData = {
      receiptId: item.id,
      studentName: profile?.name || user?.displayName || "Student / Donor",
      studentEmail: profile?.email || user?.email || undefined,
      courseName: item.course_name || cDoc?.name,
      amount: normalizePaymentAmountInr(item),
      category: item.payment_type || item.type || (isDonation ? "sadqah" : "fees"),
      paymentDomain: isDonation ? "donation" : "academic_fee",
      paymentMethod: "Razorpay Online",
      transactionId: item.provider_payment_id || item.provider_order_id,
      issueDateGregorian: dateStr,
      status: (item.state || item.status || "succeeded").toUpperCase(),
    };
    setSelectedReceipt(rData);
    setReceiptModalVisible(true);
  };

  // Filtered payment history
  const filteredHistory = useMemo(() => {
    if (historyTab === "all") return paymentHistory;
    return paymentHistory.filter((item) => {
      const isDonation = isDonationPayment(item);
      return historyTab === "donation" ? isDonation : !isDonation;
    });
  }, [paymentHistory, historyTab]);

  return (
    <View style={[styles.container, { backgroundColor: colors.background }]}>
      <View style={[styles.header, { paddingTop: insets.top + SPACING.sm, backgroundColor: colors.surface, borderBottomColor: colors.border }]}>
        <TouchableOpacity
          style={styles.backBtn}
          onPress={() => goBackOrReplace(router, "/more")}
          accessibilityRole="button"
          accessibilityLabel="Go back"
        >
          <Ionicons name="arrow-back" size={18} color={colors.textMain} />
          <Text style={[styles.backText, { color: colors.textMain }]}>Back</Text>
        </TouchableOpacity>
        <Text style={[styles.title, { color: colors.textMain }]}>Payment &amp; Donations</Text>
        <Text style={[styles.subtitle, { color: colors.textMuted }]}>Clean, Separate &amp; Authoritative Payments</Text>

        {/* Domain Segmented Switcher */}
        <View style={[styles.domainSwitcher, { backgroundColor: colors.surfaceAlt }]}>
          <TouchableOpacity
            style={[styles.domainTab, activeDomain === "academic_fee" && [styles.domainTabActive, { backgroundColor: colors.primary }]]}
            accessibilityRole="tab"
            accessibilityLabel="Academic fees tab"
            accessibilityState={{ selected: activeDomain === "academic_fee" }}
            onPress={() => {
              setActiveDomain("academic_fee");
              setStep(1);
              setError("");
            }}
          >
            <Ionicons
              name="school-outline"
              size={16}
              color={activeDomain === "academic_fee" ? "#FFFFFF" : colors.textMuted}
            />
            <Text style={[styles.domainTabText, { color: activeDomain === "academic_fee" ? "#FFFFFF" : colors.textMuted }]}>
              Academic Fees
            </Text>
          </TouchableOpacity>

          <TouchableOpacity
            style={[styles.domainTab, activeDomain === "donation" && [styles.domainTabActive, { backgroundColor: colors.primary }]]}
            accessibilityRole="tab"
            accessibilityLabel="Donations and Zakat tab"
            accessibilityState={{ selected: activeDomain === "donation" }}
            onPress={() => {
              setActiveDomain("donation");
              setStep(1);
              setError("");
            }}
          >
            <Ionicons
              name="heart-outline"
              size={16}
              color={activeDomain === "donation" ? "#FFFFFF" : colors.textMuted}
            />
            <Text style={[styles.domainTabText, { color: activeDomain === "donation" ? "#FFFFFF" : colors.textMuted }]}>
              Donations &amp; Zakat
            </Text>
          </TouchableOpacity>
        </View>
      </View>

      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={{ flex: 1 }}>
        <ScrollView contentContainerStyle={styles.body} keyboardShouldPersistTaps="always">
          {/* Labeled Step Progress */}
          <PaymentStepIndicator currentStep={step} />

          {/* STEP 1: CONFIGURE PAYMENT */}
          {step === 1 ? (
            <PaymentStepConfigure
              activeDomain={activeDomain}
              activeOrgName={activeOrg?.name}
              feeDueDay={activeOrg?.fee_due_day}
              monthlyFeeVal={monthlyFeeVal}
              upiLoading={upiLoading}
              hasUpiConfigured={hasUpiConfigured}
              hasBankConfigured={hasBankConfigured}
              hasManualPayMethod={hasManualPayMethod}
              isMslbOrg={isMslbOrg}
              courses={courses}
              selectedCourseId={selectedCourseId}
              selectedCourse={selectedCourse}
              feesAmount={feesAmount}
              orgStandardFee={orgStandardFee}
              isFreeCourse={isFreeCourse}
              freeEnrolling={freeEnrolling}
              academicType={academicType}
              courseFeeVal={courseFeeVal}
              admissionFeeVal={admissionFeeVal}
              payableAcademicAmount={payableAcademicAmount}
              donationType={donationType}
              donationAmount={donationAmount}
              donorNote={donorNote}
              payableDonationAmount={payableDonationAmount}
              onSelectCourse={setSelectedCourseId}
              onSelectAcademicType={setAcademicType}
              onLaunchUpiApp={launchSpecificUpiApp}
              onOpenDirectUpiModal={(amount, note) => {
                if (amount !== undefined) handleOpenDirectUpiModal(amount, note);
                else void handleOpenDirectUpiModal();
              }}
              onFreeEnroll={handleFreeCourseEnrollment}
              onSelectDonationType={(t) => setDonationType(t)}
              onChangeDonationAmount={setDonationAmount}
              onChangeDonorNote={setDonorNote}
              onContinueToReview={onContinueToReview}
              headerBanner={
                isOrgLoaded ? (
                  <StudentFeeDueCard
                    organizationId={activeOrg?.id}
                    organizationName={activeOrg?.name}
                    monthlyFee={monthlyFeeVal}
                    feeDueDay={activeOrg?.fee_due_day}
                    upiConfigured={hasUpiConfigured}
                    bankConfigured={hasBankConfigured}
                  />
                ) : null
              }
              styles={styles}
            />
          ) : null}

          {/* STEP 2: REVIEW SUMMARY */}
          {step === 2 ? (
            <PaymentStepReview
              activeDomain={activeDomain}
              selectedCourseName={selectedCourse?.name || selectedCourseId}
              academicType={academicType}
              donationType={donationType}
              donorNote={donorNote}
              currentTotalAmount={currentTotalAmount}
              upiLoading={upiLoading}
              hasManualPayMethod={hasManualPayMethod}
              hasUpiConfigured={hasUpiConfigured}
              hasBankConfigured={hasBankConfigured}
              bankName={activeOrg?.bank_name}
              isMslbOrg={isMslbOrg}
              openingPayment={openingPayment}
              concessionLoading={concessionLoading}
              hasDonationUrl={hasDonationUrl}
              onOpenDirectUpiModal={() => { void handleOpenDirectUpiModal(); }}
              onInitiateRazorpay={onInitiateRazorpayPayment}
              onRequestConcession={handleScholarshipConcessionRequest}
              onContactAdmissions={handleContactAdmissions}
              onProceedToDonationWeb={onProceedToDonationWeb}
              onModifySelection={() => setStep(1)}
              styles={styles}
            />
          ) : null}

          {/* STEP 3: PAYMENT IN PROGRESS / GATEWAY WINDOW */}
          {step === 3 ? (
            <PaymentStepGateway
              verifyingPayment={verifyingPayment}
              currentTotalAmount={currentTotalAmount}
              waitingTimeout={waitingTimeout}
              onOpenCheckout={() => setCheckoutModalVisible(true)}
              onCheckStatus={loadHistory}
              onBackToReview={() => setStep(2)}
              styles={styles}
            />
          ) : null}

          {/* STEP 4: SUCCESS CONFIRMATION */}
          {step === 4 ? (
            <PaymentStepSuccess
              activeDomain={activeDomain}
              selectedCourseName={selectedCourse?.name}
              payableDonationAmount={payableDonationAmount}
              donationType={donationType}
              onViewReceipt={() => {
                const latest = paymentHistory.find((p) => p.id === currentPaymentId) || {
                  id: currentPaymentId || 'RCP-' + Date.now().toString(36).toUpperCase(),
                  payment_domain: activeDomain,
                  payment_type: activeDomain === 'donation' ? donationType : academicType,
                  amount: currentTotalAmount,
                  course_name: selectedCourse?.name,
                  state: 'succeeded',
                };
                openReceiptModal(latest as any);
              }}
              onGoToCourses={() => router.replace('/(tabs)/courses')}
              onBackToHome={() => router.replace('/(tabs)')}
              onMakeAnother={() => {
                setStep(1);
                loadHistory().catch(() => {});
              }}
              styles={styles}
            />
          ) : null}

          {error ? <Text style={styles.error}>{error}</Text> : null}

          {/* CLEAN DISCREET RECEIPT ARCHIVE LINK */}
          {step === 1 ? (
            <TouchableOpacity
              style={styles.cleanReceiptRow}
              onPress={() => router.push('/payment-history')}
              activeOpacity={0.7}
              accessibilityRole="button"
              accessibilityLabel="View my private payment receipts"
            >
              <Ionicons name="receipt-outline" size={15} color={COLORS.primary} />
              <Text style={styles.cleanReceiptRowText}>Looking for your past payment receipts? View My Private Receipts</Text>
              <Ionicons name="chevron-forward" size={14} color={COLORS.primary} />
            </TouchableOpacity>
          ) : null}

          {/* ADMIN FEE & PAYMENT MANAGEMENT (Dedicated Single-Home for Admins) */}
          {isAdmin && step === 1 ? (
            <View style={styles.adminFeeCard}>
              <View style={styles.sectionHeaderRow}>
                <Ionicons name="settings-outline" size={20} color={COLORS.primary} />
                <Text style={styles.cardTitle}>Madrasa Fee & Payment Governance</Text>
              </View>
              <Text style={styles.adminFeeSub}>
                Configure standard academic fee and public donation appeal note for this madrasa.
              </Text>

              <Text style={[styles.label, { marginTop: 12 }]}>Standard Monthly Fee Amount (INR)</Text>
              <TextInput
                style={styles.adminInput}
                keyboardType="numeric"
                placeholder="e.g. 500"
                value={adminFeeInput}
                onChangeText={setAdminFeeInput}
              />

              <Text style={[styles.label, { marginTop: 12 }]}>Donation Appeal Note</Text>
              <TextInput
                style={[styles.adminInput, styles.adminTextArea]}
                multiline
                placeholder="Write appeal message for Sadaqah & Zakat contributors..."
                value={adminDonationNote}
                onChangeText={setAdminDonationNote}
              />

              {adminSaveMessage ? (
                <Text style={styles.adminSuccessText}>{adminSaveMessage}</Text>
              ) : null}

              <TouchableOpacity
                style={[styles.primaryBtn, { marginTop: 12 }]}
                onPress={handleSaveAdminFeeSettings}
                disabled={savingAdminSettings}
                accessibilityRole="button"
                accessibilityLabel="Save fee and donation settings"
                accessibilityState={{ disabled: savingAdminSettings, busy: savingAdminSettings }}
              >
                {savingAdminSettings ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <View style={styles.btnRow}>
                    <Ionicons name="save-outline" size={18} color="#FFFFFF" />
                    <Text style={styles.primaryBtnText}>Save Fee & Donation Settings</Text>
                  </View>
                )}
              </TouchableOpacity>

              <TouchableOpacity
                style={styles.adminAuditBtn}
                onPress={() => router.push('/admin/payments')}
                accessibilityRole="button"
                accessibilityLabel="Open admin payment ledger and audits"
              >
                <Ionicons name="receipt-outline" size={16} color={COLORS.primary} />
                <Text style={styles.adminAuditBtnText}>Open Admin Payment Ledger & Audits</Text>
                <Ionicons name="chevron-forward" size={14} color={COLORS.primary} />
              </TouchableOpacity>
            </View>
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>

      {/* RAZORPAY WEBVIEW MODAL */}
      <Modal
        visible={checkoutModalVisible}
        animationType="slide"
        onRequestClose={() => setCheckoutModalVisible(false)}
      >
        <View style={{ flex: 1, backgroundColor: COLORS.background }}>
          <View style={[styles.header, { paddingTop: insets.top + SPACING.sm, flexDirection: "row", justifyContent: "space-between", alignItems: "center" }]}>
            <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
              <Ionicons name="shield-checkmark" size={20} color={COLORS.primary} />
              <Text style={styles.title}>Secure Razorpay Checkout</Text>
            </View>
            <TouchableOpacity style={{ padding: 8 }} onPress={() => setCheckoutModalVisible(false)} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }} accessibilityRole="button" accessibilityLabel="Close payment checkout">
              <Ionicons name="close" size={24} color={COLORS.text} />
            </TouchableOpacity>
          </View>
          {checkoutData ? (
            <WebView
              originWhitelist={["*"]}
              source={{ html: checkoutHtml }}
              onMessage={(event) => {
                try {
                  const data = JSON.parse(event.nativeEvent.data);
                  if (data.event === "PAYMENT_SUCCESS") {
                    setCheckoutModalVisible(false);
                    const paymentId = data.payment_id;
                    const orderId = data.order_id;
                    const signature = data.signature;
                    if (currentPaymentId && orderId && paymentId && signature) {
                      setVerifyingPayment(true);
                      verifyRazorpayPayment({
                        paymentDocId: currentPaymentId,
                        orderId,
                        paymentId,
                        signature,
                      })
                        .then((res) => {
                          if (res?.success) {
                            setStep(4);
                            loadHistory().catch(() => {});
                            openReceiptModal({
                              id: currentPaymentId,
                              user_id: user?.uid || "",
                              payment_domain: activeDomain,
                              payment_type: activeDomain === "donation" ? donationType : academicType,
                              amount: currentTotalAmount,
                              course_id: selectedCourseId,
                              course_name: selectedCourse?.name,
                              provider_order_id: orderId,
                              provider_payment_id: paymentId,
                              state: "succeeded",
                            } as any);
                          } else {
                            const pendingMsg = "Payment received! Verification is still syncing. Please DO NOT pay again — check Payment History in a minute.";
                            setError(pendingMsg);
                            setStep(4);
                            loadHistory().catch(() => {});
                            Alert.alert("Verification Pending", pendingMsg);
                          }
                        })
                        .catch((err) => {
                          logFirestoreFailure(
                            { collection: "payments", operation: "update", query: "verifyRazorpayPayment callable fallback to webhook", role: profile?.role, status: profile?.status },
                            err
                          );
                          const pendingMsg = `Payment received (Ref: ${paymentId}). Automatic confirmation is pending — please DO NOT pay again. Refresh Payment History in a few moments.`;
                          setError(pendingMsg);
                          setStep(4);
                          loadHistory().catch(() => {});
                          Alert.alert("Payment Received — Confirming", pendingMsg);
                        })
                        .finally(() => {
                          setVerifyingPayment(false);
                        });
                    }
                  } else if (data.event === "MODAL_CLOSED") {
                    setCheckoutModalVisible(false);
                  } else if (data.event === "PAYMENT_FAILED") {
                    setCheckoutModalVisible(false);
                    setError(data.error?.description || "Payment failed. Please try again.");
                    setStep(2);
                  }
                } catch {
                  // Ignore JSON parse error from non-JSON message
                }
              }}
              onShouldStartLoadWithRequest={(request) => {
                const u = request.url;
                if (!u) return true;

                // Handle standard UPI schemes
                const isUpiScheme =
                  u.startsWith("upi://") ||
                  u.startsWith("phonepe://") ||
                  u.startsWith("paytmmp://") ||
                  u.startsWith("paytm://") ||
                  u.startsWith("gpay://") ||
                  u.startsWith("tez://") ||
                  u.startsWith("bhim://") ||
                  u.startsWith("credpay://") ||
                  u.startsWith("mobikwik://") ||
                  u.startsWith("whatsapp://");

                if (isUpiScheme) {
                  Linking.openURL(u).catch((err) => {
                    console.warn("[Razorpay] Failed to open UPI scheme URL:", err);
                  });
                  return false;
                }

                // Handle Android Intent URLs (frequently emitted by Razorpay UPI on Android)
                if (u.startsWith("intent://")) {
                  try {
                    let targetUrl = "";
                    if (u.includes("scheme=upi")) {
                      const match = u.match(/^intent:\/\/([^#]+)/);
                      if (match && match[1]) {
                        targetUrl = "upi://" + match[1];
                      }
                    } else if (u.includes("data=upi")) {
                      const match = u.match(/data=([^;]+)/);
                      if (match && match[1]) {
                        targetUrl = decodeURIComponent(match[1]);
                      }
                    }

                    if (targetUrl) {
                      Linking.openURL(targetUrl).catch(() => {
                        Linking.openURL(u).catch(() => {});
                      });
                      return false;
                    } else {
                      Linking.openURL(u).catch(() => {});
                      return false;
                    }
                  } catch {
                    Linking.openURL(u).catch(() => {});
                    return false;
                  }
                }

                return true;
              }}
              javaScriptEnabled={true}
              domStorageEnabled={true}
              startInLoadingState={true}
              renderLoading={() => (
                <View style={[StyleSheet.absoluteFill, { justifyContent: "center", alignItems: "center", backgroundColor: COLORS.background }]}>
                  <ActivityIndicator size="large" color={COLORS.primary} />
                  <Text style={{ marginTop: 12, ...TYPOGRAPHY.label, color: COLORS.textMuted }}>Loading Razorpay Gateway...</Text>
                </View>
              )}
            />
          ) : null}
        </View>
      </Modal>

      {/* DIRECT 1-TAP UPI PAYMENT MODAL */}
      <Modal
        visible={directUpiModalVisible}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setDirectUpiModalVisible(false)}
      >
        <View style={styles.directUpiModalOverlay}>
          <View style={styles.directUpiModalSheet}>
            <View style={styles.directUpiSheetHeader}>
              <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
                <View style={styles.directUpiIconWrap}>
                  <Ionicons name="flash" size={18} color="#FFFFFF" />
                </View>
                <View>
                  <Text style={styles.directUpiSheetTitle}>
                    {hasUpiConfigured ? "Direct UPI Payment" : "Direct Bank Transfer (NEFT / IMPS)"}
                  </Text>
                  <Text style={styles.directUpiSheetSubtitle}>
                    {hasUpiConfigured ? "براہ راست یو پی آئی ادائیگی" : "براہ راست بینک ٹرانسفر"}
                  </Text>
                </View>
              </View>
              <TouchableOpacity
                style={styles.directUpiCloseBtn}
                accessibilityRole="button"
                accessibilityLabel="Close direct payment modal"
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                onPress={() => setDirectUpiModalVisible(false)}
              >
                <Ionicons name="close" size={20} color={COLORS.text} />
              </TouchableOpacity>
            </View>

            <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: SPACING.xl }}>
              {/* AMOUNT & PAYEE SUMMARY */}
              <View style={styles.directUpiSummaryBox}>
                <Text style={styles.directUpiSummaryLabel}>Total Amount Payable</Text>
                <Text style={styles.directUpiSummaryAmount}>₹{(directUpiAmountOverride ?? currentTotalAmount).toLocaleString()}</Text>
                <Text style={styles.directUpiSummaryPayee}>
                  Payee: {activeOrg?.name || DEFAULT_ORGANIZATION_NAME}
                </Text>
                <Text style={styles.directUpiSummaryPurpose}>
                  Purpose: {directUpiPurposeOverride || (activeDomain === "academic_fee" ? `Course Fee (${selectedCourse?.name || "Academic"})` : `Donation (${donationType.toUpperCase()})`)}
                </Text>
              </View>

              {/* STEP 1 & 2: LAUNCH INSTALLED UPI APPS / COPY UPI ID OR SCAN QR (ONLY WHEN UPI CONFIGURED) */}
              {hasUpiConfigured ? (
                <>
                  <Text style={styles.directUpiSectionTitle}>1. Tap to Pay via Installed App</Text>
              <Text style={styles.directUpiSectionDesc}>
                Tap your preferred app to open and complete payment directly:
              </Text>

              <View style={styles.directUpiAppGrid}>
                <TouchableOpacity
                  style={[styles.directUpiAppBtn, { borderColor: "#5F259F" }]}
                  accessibilityRole="button"
                  accessibilityLabel="Pay with PhonePe"
                  onPress={() => launchSpecificUpiApp("phonepe")}
                  activeOpacity={0.8}
                >
                  <View style={[styles.appCircle, { backgroundColor: "#5F259F" }]}>
                    <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 13 }}>Pe</Text>
                  </View>
                  <Text style={styles.directUpiAppName}>PhonePe</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.directUpiAppBtn, { borderColor: "#1A73E8" }]}
                  accessibilityRole="button"
                  accessibilityLabel="Pay with Google Pay"
                  onPress={() => launchSpecificUpiApp("gpay")}
                  activeOpacity={0.8}
                >
                  <View style={[styles.appCircle, { backgroundColor: "#1A73E8" }]}>
                    <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 13 }}>G</Text>
                  </View>
                  <Text style={styles.directUpiAppName}>Google Pay</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.directUpiAppBtn, { borderColor: "#00B9F5" }]}
                  accessibilityRole="button"
                  accessibilityLabel="Pay with Paytm"
                  onPress={() => launchSpecificUpiApp("paytm")}
                  activeOpacity={0.8}
                >
                  <View style={[styles.appCircle, { backgroundColor: "#00B9F5" }]}>
                    <Text style={{ color: "#FFFFFF", fontWeight: "900", fontSize: 11 }}>Paytm</Text>
                  </View>
                  <Text style={styles.directUpiAppName}>Paytm</Text>
                </TouchableOpacity>

                <TouchableOpacity
                  style={[styles.directUpiAppBtn, { borderColor: "#059669" }]}
                  accessibilityRole="button"
                  accessibilityLabel="Pay with any installed UPI app"
                  onPress={() => launchSpecificUpiApp("universal")}
                  activeOpacity={0.8}
                >
                  <View style={[styles.appCircle, { backgroundColor: "#059669" }]}>
                    <Ionicons name="apps" size={16} color="#FFFFFF" />
                  </View>
                  <Text style={styles.directUpiAppName}>Any UPI App</Text>
                </TouchableOpacity>
              </View>

              {/* STEP 2: COPY UPI ID OR SCAN QR */}
              <Text style={[styles.directUpiSectionTitle, { marginTop: SPACING.md }]}>
                2. Or Pay via UPI ID / QR Code
              </Text>

              <View style={styles.upiVpaContainer}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.upiVpaLabel}>Official Institutional UPI ID (VPA):</Text>
                  <Text style={styles.upiVpaText} selectable={true}>{directUpiVpa}</Text>
                </View>
                <TouchableOpacity
                  style={[styles.upiCopyBtn, upiCopied && styles.upiCopyBtnActive]}
                  accessibilityRole="button"
                  accessibilityLabel={upiCopied ? "UPI ID copied" : "Copy official UPI ID"}
                  onPress={handleCopyUpiId}
                >
                  <Ionicons
                    name={upiCopied ? "checkmark" : "copy-outline"}
                    size={16}
                    color={upiCopied ? "#10B981" : COLORS.primary}
                  />
                  <Text style={[styles.upiCopyBtnText, upiCopied && { color: "#10B981" }]}>
                    {upiCopied ? "Copied" : "Copy"}
                  </Text>
                </TouchableOpacity>
              </View>

              {/* DYNAMIC QR CODE */}
              <View style={styles.qrCodeBox}>
                <RNImage
                  accessibilityLabel="UPI payment QR code"
                  source={{
                    uri: generateQrSvgDataUri(
                      `upi://pay?pa=${directUpiVpa}&pn=${encodeURIComponent(activeOrg?.upi_name || activeOrg?.name || 'Suffah Madrasa')}&am=${directUpiAmountOverride ?? currentTotalAmount}&cu=INR&tn=${encodeURIComponent(
                        directUpiPurposeOverride || (activeDomain === "academic_fee" ? `Fee: ${selectedCourse?.name || "Course"}` : "Donation")
                      )}`,
                      250,
                      '#075B49',
                      '#FFFFFF',
                    ),
                  }}
                  style={styles.qrCodeImage}
                  resizeMode="contain"
                />
                <Text style={styles.qrCodeCaption}>
                  Scan using Google Pay, PhonePe, Paytm, or BHIM from any mobile
                </Text>
              </View>
                </>
              ) : null}

              {/* OFFICIAL MADRASA BANK ACCOUNT (NEFT / IMPS / NETBANKING) */}
              {(Boolean(activeOrg?.account_number) || Boolean(activeOrg?.bank_name)) && (
                <BankAccountDetailsCard
                  organizationName={activeOrg?.name}
                  accountHolder={activeOrg?.account_holder}
                  bankName={activeOrg?.bank_name}
                  accountNumber={activeOrg?.account_number}
                  ifscCode={activeOrg?.ifsc_code}
                  feeInstructions={activeOrg?.fee_instructions}
                  copiedBankAcc={copiedBankAcc}
                  copiedIfsc={copiedIfsc}
                  onCopyAccountNumber={async () => {
                    await Clipboard.setStringAsync(activeOrg?.account_number || '');
                    setCopiedBankAcc(true);
                    setTimeout(() => setCopiedBankAcc(false), 2500);
                  }}
                  onCopyIfsc={async () => {
                    await Clipboard.setStringAsync(activeOrg?.ifsc_code || '');
                    setCopiedIfsc(true);
                    setTimeout(() => setCopiedIfsc(false), 2500);
                  }}
                />
              )}

              {/* STEP 3: SUBMIT UTR / REFERENCE + OPTIONAL SCREENSHOT PROOF */}
              <View style={styles.utrSubmissionBox}>
                <Text style={styles.utrHeading}>
                  {hasUpiConfigured ? "3. Enter Reference / UTR Number" : "2. Enter Bank Transfer / IMPS / NEFT UTR"}
                </Text>
                <Text style={styles.utrSubtext}>
                  After completing the payment in your UPI app or NetBanking, paste or enter the UTR / Bank Transaction Reference ID and optionally attach your screenshot:
                </Text>
                <View style={styles.utrInputRow}>
                  <TextInput
                    style={[styles.utrInput, { flex: 1 }]}
                    placeholder="e.g. 412345678901 or SBINR..."
                    placeholderTextColor={COLORS.textMuted}
                    value={directUpiUtr}
                    onChangeText={setDirectUpiUtr}
                    keyboardType="default"
                    maxLength={36}
                    autoCapitalize="characters"
                  />
                  <TouchableOpacity
                    style={[styles.pasteUtrBtn, directUpiPasted && styles.pasteUtrBtnActive]}
                    onPress={handlePasteUtr}
                    accessibilityRole="button"
                    accessibilityLabel="Paste UTR from clipboard"
                    activeOpacity={0.8}
                  >
                    <Ionicons
                      name={directUpiPasted ? "checkmark" : "clipboard-outline"}
                      size={15}
                      color={directUpiPasted ? "#059669" : "#92400E"}
                    />
                    <Text style={[styles.pasteUtrBtnText, directUpiPasted && { color: "#059669" }]}>
                      {directUpiPasted ? "Pasted" : "Paste UTR"}
                    </Text>
                  </TouchableOpacity>
                </View>

                {/* Optional Payment Screenshot Proof */}
                <View style={styles.proofPickerRow}>
                  {directUpiProofUri ? (
                    <View style={styles.proofPreviewWrap}>
                      <Image source={{ uri: directUpiProofUri }} style={styles.proofThumb} contentFit="cover" cachePolicy="memory-disk" accessibilityLabel="Uploaded payment proof thumbnail" />
                      <View style={{ flex: 1 }}>
                        <Text style={styles.proofReadyTitle}>Screenshot Attached</Text>
                        <Text style={styles.proofReadySub}>Helps Admin verify your payment faster</Text>
                      </View>
                      <TouchableOpacity
                        onPress={() => setDirectUpiProofUri(null)}
                        accessibilityRole="button"
                        accessibilityLabel="Remove attached screenshot"
                        style={styles.removeProofBtn}
                      >
                        <Ionicons name="close-circle" size={20} color="#DC2626" />
                      </TouchableOpacity>
                    </View>
                  ) : (
                    <TouchableOpacity
                      style={styles.attachProofBtn}
                      onPress={handlePickPaymentProof}
                      accessibilityRole="button"
                      accessibilityLabel="Attach payment screenshot optional"
                      activeOpacity={0.8}
                    >
                      <Ionicons name="image-outline" size={16} color="#92400E" />
                      <Text style={styles.attachProofText}>Attach Payment Screenshot (Optional)</Text>
                    </TouchableOpacity>
                  )}
                </View>
                <TouchableOpacity
                  style={[
                    styles.primaryBtn,
                    (!directUpiUtr.trim() || directUpiSubmitting) && styles.primaryBtnDisabled,
                  ]}
                  accessibilityRole="button"
                  accessibilityLabel="Submit UPI payment proof"
                  accessibilityState={{ disabled: !directUpiUtr.trim() || directUpiSubmitting, busy: directUpiSubmitting }}
                  onPress={handleSubmitDirectUpiPayment}
                  disabled={!directUpiUtr.trim() || directUpiSubmitting}
                >
                  {directUpiSubmitting ? (
                    <ActivityIndicator size="small" color="#FFFFFF" />
                  ) : (
                    <View style={styles.btnRow}>
                      <Ionicons name="checkmark-done" size={18} color="#FFFFFF" />
                      <Text style={styles.primaryBtnText}>Submit UPI Payment Proof</Text>
                    </View>
                  )}
                </TouchableOpacity>
              </View>
            </ScrollView>
          </View>
        </View>
      </Modal>

      {/* ISLAMIC RECEIPT MODAL */}
      <IslamicReceiptModal
        visible={receiptModalVisible}
        receipt={selectedReceipt}
        onClose={() => {
          setReceiptModalVisible(false);
          setSelectedReceipt(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  header: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.sm },
  backBtn: { flexDirection: "row", alignItems: "center", gap: 6, marginBottom: SPACING.xs },
  backText: { ...TYPOGRAPHY.label, color: COLORS.textMuted },
  title: { ...TYPOGRAPHY.title, color: COLORS.text, fontSize: 22 },
  subtitle: { ...TYPOGRAPHY.body, color: COLORS.textMuted, fontSize: 13, marginBottom: SPACING.sm },
  domainSwitcher: {
    flexDirection: "row",
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.lg,
    padding: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: 4,
  },
  domainTab: {
    flex: 1,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
  },
  domainTabActive: {
    backgroundColor: COLORS.primary,
    ...SHADOWS.card,
  },
  domainTabText: {
    ...TYPOGRAPHY.label,
    fontSize: 13,
    color: COLORS.textMuted,
    fontWeight: "600",
  },
  domainTabTextActive: {
    color: "#FFFFFF",
    fontWeight: "700",
  },
  body: { paddingHorizontal: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  stepRow: { flexDirection: "row", gap: SPACING.xs, marginVertical: SPACING.xs },
  stepDot: { height: 6, flex: 1, backgroundColor: COLORS.border, borderRadius: 3 },
  stepDotActive: { backgroundColor: COLORS.primary },
  card: { backgroundColor: COLORS.surface, borderRadius: RADIUS.xxl, padding: SPACING.lg, ...SHADOWS.card, gap: SPACING.sm },
  sectionHeaderRow: { flexDirection: "row", alignItems: "center", gap: 8, marginBottom: 4 },
  cardTitle: { ...TYPOGRAPHY.heading, fontSize: 17, color: COLORS.text },
  islamicBismillah: { textAlign: "center", color: "#C6A15B", fontSize: 16, fontWeight: "700", marginVertical: 4 },
  label: { ...TYPOGRAPHY.label, color: COLORS.text, marginTop: SPACING.xs, fontWeight: "700" },
  courseChipsScroll: { flexDirection: "row", gap: SPACING.sm, paddingVertical: 4 },
  courseCardChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    backgroundColor: COLORS.surface,
    minWidth: 120,
    gap: 6,
  },
  courseCardChipActive: {
    borderColor: COLORS.primary,
    backgroundColor: "#F0FDF4",
    borderWidth: 2,
  },
  courseCardName: { ...TYPOGRAPHY.body, fontSize: 13, fontWeight: "600", color: COLORS.text },
  courseCardNameActive: { color: COLORS.primary, fontWeight: "700" },
  courseFeeBadge: {
    backgroundColor: COLORS.surfaceAlt,
    paddingHorizontal: 8,
    paddingVertical: 2,
    borderRadius: RADIUS.full,
    alignSelf: "flex-start",
  },
  courseFeeBadgeActive: {
    backgroundColor: "#DCFCE7",
  },
  courseFeeText: { fontSize: 11, fontWeight: "700", color: COLORS.textMuted },
  courseFeeTextActive: { color: "#166534" },
  freeCourseBox: {
    flexDirection: "row",
    alignItems: "center",
    backgroundColor: "#ECFDF5",
    borderWidth: 1,
    borderColor: "#10B981",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 12,
    marginTop: SPACING.xs,
  },
  freeCourseTitle: { ...TYPOGRAPHY.heading, fontSize: 15, color: "#075B49" },
  freeCourseSubtitle: { ...TYPOGRAPHY.body, fontSize: 12, color: "#075B49", marginTop: 2 },
  freeEnrollBtn: {
    backgroundColor: "#10B981",
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    borderRadius: RADIUS.md,
    alignItems: "center",
  },
  freeEnrollBtnText: { color: "#FFFFFF", fontWeight: "700", fontSize: 13 },
  choiceRow: { flexDirection: "row", flexWrap: "wrap", gap: SPACING.xs, marginTop: 4 },
  choiceChip: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.full, paddingHorizontal: SPACING.md, paddingVertical: 8, backgroundColor: COLORS.surface },
  choiceChipActive: { borderColor: COLORS.primary, backgroundColor: "#E8F5E9" },
  choiceText: { ...TYPOGRAPHY.body, fontSize: 12, color: COLORS.textMuted },
  choiceTextActive: { color: COLORS.primary, fontWeight: "700" },
  presetsRow: { flexDirection: "row", gap: SPACING.xs, marginTop: 4 },
  presetBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.md,
    paddingVertical: 8,
    alignItems: "center",
    backgroundColor: COLORS.surface,
  },
  presetBtnActive: {
    borderColor: COLORS.primary,
    backgroundColor: "#E8F5E9",
  },
  presetBtnText: { ...TYPOGRAPHY.label, fontSize: 12, color: COLORS.textMuted },
  presetBtnTextActive: { color: COLORS.primary, fontWeight: "700" },
  breakdownBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 6,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: SPACING.xs,
  },
  breakdownTitle: { ...TYPOGRAPHY.label, fontSize: 12, fontWeight: "700", color: COLORS.textMuted, textTransform: "uppercase" },
  breakdownRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  breakdownLabel: { ...TYPOGRAPHY.body, fontSize: 13, color: COLORS.textMuted },
  breakdownValue: { ...TYPOGRAPHY.body, fontSize: 13, fontWeight: "600", color: COLORS.text },
  breakdownTotalRow: { borderTopWidth: 1, borderTopColor: COLORS.border, paddingTop: 6, marginTop: 4 },
  breakdownTotalLabel: { ...TYPOGRAPHY.heading, fontSize: 14, color: COLORS.primary },
  breakdownTotalValue: { ...TYPOGRAPHY.heading, fontSize: 18, color: COLORS.primary },
  input: { borderWidth: 1, borderColor: COLORS.border, borderRadius: RADIUS.lg, paddingHorizontal: SPACING.md, paddingVertical: 10, fontSize: 15, color: COLORS.text, backgroundColor: COLORS.surface, marginTop: 4 },
  donationNoticeBox: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: RADIUS.md,
    padding: SPACING.sm,
    marginTop: SPACING.xs,
  },
  donationNoticeText: { ...TYPOGRAPHY.body, fontSize: 11, color: "#166534", flex: 1, lineHeight: 15 },
  policyNoticeBox: {
    backgroundColor: "#F0FDF4",
    borderWidth: 1,
    borderColor: "#BBF7D0",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    gap: 4,
    marginTop: SPACING.xs,
    marginBottom: SPACING.xs,
  },
  policyNoticeTitle: { ...TYPOGRAPHY.label, fontSize: 13, fontWeight: "700", color: "#166534" },
  policyNoticeText: { ...TYPOGRAPHY.body, fontSize: 12, color: "#166534", lineHeight: 16 },
  primaryBtn: { backgroundColor: COLORS.primary, borderRadius: RADIUS.lg, paddingVertical: 14, alignItems: "center", justifyContent: "center", marginTop: SPACING.xs },
  primaryBtnDisabled: { opacity: 0.7 },
  primaryBtnText: { ...TYPOGRAPHY.heading, color: "#FFFFFF", fontSize: 15 },
  instantAccessBadge: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#F0FDF4",
    paddingVertical: 8,
    paddingHorizontal: SPACING.md,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: "#BBF7D0",
    marginTop: 6,
  },
  instantAccessText: {
    ...TYPOGRAPHY.label,
    fontSize: 12,
    color: "#166534",
    fontWeight: "600",
  },
  secondaryConcessionBtn: {
    borderRadius: RADIUS.lg,
    paddingVertical: 12,
    alignItems: "center",
    justifyContent: "center",
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.surfaceAlt,
    marginTop: 8,
  },
  secondaryConcessionText: {
    ...TYPOGRAPHY.body,
    color: COLORS.primary,
    fontSize: 13,
    fontWeight: "600",
  },
  contactAdmissionsLink: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    paddingVertical: 8,
    marginTop: 4,
  },
  contactAdmissionsText: {
    ...TYPOGRAPHY.body,
    color: COLORS.textMuted,
    fontSize: 12,
  },
  secondaryBtn: { borderRadius: RADIUS.lg, paddingVertical: 12, alignItems: "center", justifyContent: "center", borderWidth: 1, borderColor: COLORS.border, marginTop: 6 },
  secondaryBtnText: { ...TYPOGRAPHY.body, color: COLORS.textMuted, fontSize: 13 },
  btnRow: { flexDirection: "row", alignItems: "center", gap: SPACING.xs },
  reviewBox: { backgroundColor: COLORS.surfaceAlt, borderRadius: RADIUS.lg, padding: SPACING.md, gap: SPACING.xs, borderWidth: 1, borderColor: COLORS.border },
  reviewRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", paddingVertical: 2 },
  reviewLabel: { ...TYPOGRAPHY.body, fontSize: 13, color: COLORS.textMuted },
  reviewValue: { ...TYPOGRAPHY.body, fontSize: 13, color: COLORS.text, fontWeight: "600" },
  reviewAmount: { ...TYPOGRAPHY.heading, color: COLORS.primary, fontSize: 18 },
  statusCenter: { alignItems: "center", paddingVertical: SPACING.lg, gap: SPACING.sm },
  statusTitle: { ...TYPOGRAPHY.heading, fontSize: 19, color: COLORS.text },
  statusDescription: { ...TYPOGRAPHY.body, textAlign: "center", color: COLORS.textMuted, paddingHorizontal: SPACING.md, fontSize: 13 },
  successBadge: { marginBottom: SPACING.xs },
  successTitle: { ...TYPOGRAPHY.title, color: "#10B981", fontSize: 20, textAlign: "center" },
  islamicDuaText: { color: "#C6A15B", fontSize: 17, fontWeight: "700", textAlign: "center" },
  successSubtitle: { ...TYPOGRAPHY.body, textAlign: "center", color: COLORS.textMuted, paddingHorizontal: SPACING.md, marginBottom: SPACING.md, fontSize: 13 },
  timeoutNotice: { backgroundColor: "#FEF3C7", borderRadius: RADIUS.md, padding: SPACING.md, gap: SPACING.xs, marginTop: SPACING.md, width: "100%", alignItems: "center" },
  timeoutText: { ...TYPOGRAPHY.body, fontSize: 12, color: "#92400E", textAlign: "center" },
  refreshBtn: { flexDirection: "row", alignItems: "center", gap: 6, paddingVertical: 6 },
  refreshBtnText: { ...TYPOGRAPHY.label, color: COLORS.primary, fontWeight: "700" },
  cancelLink: { marginTop: SPACING.md, padding: 8 },
  cancelLinkText: { ...TYPOGRAPHY.label, color: COLORS.textMuted },
  error: { color: "#EF4444", textAlign: "center", marginTop: SPACING.xs },
  cleanReceiptRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.surface,
    paddingHorizontal: SPACING.md,
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: SPACING.md,
    gap: 8,
  },
  cleanReceiptRowText: {
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: "600",
    flex: 1,
  },
  historyContainer: { marginTop: SPACING.lg, gap: SPACING.sm },
  historyHeader: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  historyTitle: { ...TYPOGRAPHY.heading, fontSize: 15, color: COLORS.text },
  historyFilterRow: { flexDirection: "row", gap: 4 },
  historyFilterChip: { paddingHorizontal: 8, paddingVertical: 4, borderRadius: RADIUS.full, backgroundColor: COLORS.surfaceAlt },
  historyFilterChipActive: { backgroundColor: COLORS.primary },
  historyFilterText: { fontSize: 11, color: COLORS.textMuted, fontWeight: "600" },
  historyFilterTextActive: { color: "#FFFFFF", fontWeight: "700" },
  historyEmpty: { ...TYPOGRAPHY.body, color: COLORS.textMuted, fontStyle: "italic", fontSize: 13 },
  historyCard: { backgroundColor: COLORS.surface, borderRadius: RADIUS.lg, padding: SPACING.md, borderWidth: 1, borderColor: COLORS.border, gap: 4 },
  historyHeaderRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  historyType: { ...TYPOGRAPHY.label, fontWeight: "700", color: COLORS.text, fontSize: 12 },
  historyBadge: { paddingHorizontal: 8, paddingVertical: 2, borderRadius: RADIUS.full },
  badgeSuccess: { backgroundColor: "#D1FAE5" },
  badgePending: { backgroundColor: "#FEF3C7" },
  badgeText: { fontSize: 10, fontWeight: "700" },
  badgeTextSuccess: { color: "#075B49" },
  badgeTextPending: { color: "#92400E" },
  historyAmount: { ...TYPOGRAPHY.heading, fontSize: 16, color: COLORS.primary },
  historyCourse: { fontSize: 12, color: COLORS.textMuted },
  historyRef: { ...TYPOGRAPHY.label, fontSize: 11, color: COLORS.textMuted },

  // Direct UPI & Payment Methods Styles
  paymentMethodsContainer: { marginTop: SPACING.sm, gap: SPACING.md },
  paymentMethodsHeading: { ...TYPOGRAPHY.label, color: COLORS.text, fontWeight: "700", fontSize: 13 },
  directUpiCard: {
    backgroundColor: "#F0FDF4",
    borderWidth: 2,
    borderColor: "#10B981",
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  directUpiHeaderRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
  },
  upiBadgeRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    flex: 1,
  },
  directUpiIconWrap: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: "#059669",
    alignItems: "center",
    justifyContent: "center",
  },
  directUpiCardTitle: {
    ...TYPOGRAPHY.heading,
    fontSize: 16,
    color: "#075B49",
  },
  directUpiCardSubtitle: {
    ...TYPOGRAPHY.body,
    fontSize: 11,
    color: "#075B49",
    fontWeight: "600",
    marginTop: 1,
  },
  upiAppsPillsRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    marginTop: 2,
  },
  upiAppPill: {
    borderWidth: 1,
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: "#FFFFFF",
  },
  upiAppPillText: {
    fontSize: 11,
    fontWeight: "700",
  },
  directUpiBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#059669",
    paddingVertical: 12,
    borderRadius: RADIUS.lg,
    marginTop: 4,
  },
  directUpiBtnText: {
    ...TYPOGRAPHY.heading,
    color: "#FFFFFF",
    fontSize: 14,
  },
  razorpayCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.xl,
    padding: SPACING.md,
    gap: SPACING.sm,
    ...SHADOWS.card,
  },
  razorpayPill: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADIUS.full,
    paddingHorizontal: 8,
    paddingVertical: 3,
    backgroundColor: COLORS.surfaceAlt,
  },
  razorpayPillText: {
    fontSize: 11,
    color: COLORS.textMuted,
    fontWeight: "600",
  },
  directUpiModalOverlay: {
    flex: 1,
    backgroundColor: "rgba(0,0,0,0.55)",
    justifyContent: "flex-end",
  },
  directUpiModalSheet: {
    backgroundColor: COLORS.background,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
    maxHeight: "90%",
  },
  directUpiSheetHeader: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingBottom: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
  },
  directUpiSheetTitle: {
    ...TYPOGRAPHY.heading,
    fontSize: 17,
    color: COLORS.text,
  },
  directUpiSheetSubtitle: {
    ...TYPOGRAPHY.body,
    fontSize: 12,
    color: "#C6A15B",
    fontWeight: "700",
  },
  directUpiCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: COLORS.surfaceAlt,
    alignItems: "center",
    justifyContent: "center",
  },
  directUpiSummaryBox: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.sm,
    borderWidth: 1,
    borderColor: COLORS.border,
    alignItems: "center",
    gap: 3,
  },
  directUpiSummaryLabel: {
    ...TYPOGRAPHY.label,
    fontSize: 12,
    color: COLORS.textMuted,
    textTransform: "uppercase",
  },
  directUpiSummaryAmount: {
    ...TYPOGRAPHY.title,
    fontSize: 26,
    color: "#059669",
    fontWeight: "900",
  },
  directUpiSummaryPayee: {
    ...TYPOGRAPHY.body,
    fontSize: 12,
    fontWeight: "700",
    color: COLORS.text,
  },
  directUpiSummaryPurpose: {
    ...TYPOGRAPHY.body,
    fontSize: 11,
    color: COLORS.textMuted,
  },
  directUpiSectionTitle: {
    ...TYPOGRAPHY.heading,
    fontSize: 14,
    color: COLORS.text,
    marginTop: SPACING.sm,
  },
  directUpiSectionDesc: {
    ...TYPOGRAPHY.body,
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
  },
  directUpiAppGrid: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 8,
    marginTop: SPACING.xs,
  },
  directUpiAppBtn: {
    flex: 1,
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    paddingVertical: 10,
    alignItems: "center",
    borderWidth: 1.5,
    gap: 6,
  },
  appCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: "center",
    justifyContent: "center",
  },
  directUpiAppName: {
    ...TYPOGRAPHY.label,
    fontSize: 11,
    fontWeight: "700",
    color: COLORS.text,
  },
  upiVpaContainer: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginTop: SPACING.xs,
    gap: 8,
  },
  upiVpaLabel: {
    ...TYPOGRAPHY.label,
    fontSize: 11,
    color: COLORS.textMuted,
  },
  upiVpaText: {
    ...TYPOGRAPHY.heading,
    fontSize: 15,
    color: COLORS.primary,
    marginTop: 2,
  },
  upiCopyBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: RADIUS.md,
  },
  upiCopyBtnActive: {
    backgroundColor: "#DCFCE7",
    borderColor: "#10B981",
  },
  upiCopyBtnText: {
    ...TYPOGRAPHY.label,
    fontSize: 12,
    color: COLORS.primary,
    fontWeight: "700",
  },
  qrCodeBox: {
    alignItems: "center",
    justifyContent: "center",
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.xs,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  qrCodeImage: {
    width: 170,
    height: 170,
    borderRadius: RADIUS.md,
  },
  qrCodeCaption: {
    ...TYPOGRAPHY.body,
    fontSize: 11,
    color: COLORS.textMuted,
    textAlign: "center",
    marginTop: 8,
  },
  utrSubmissionBox: {
    backgroundColor: "#FEF3C7",
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.md,
    borderWidth: 1,
    borderColor: "#FCD34D",
    gap: 8,
  },
  utrHeading: {
    ...TYPOGRAPHY.heading,
    fontSize: 13,
    color: "#92400E",
  },
  utrSubtext: {
    ...TYPOGRAPHY.body,
    fontSize: 11,
    color: "#78350F",
    lineHeight: 16,
  },
  utrInputRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: 8,
  },
  pasteUtrBtn: {
    flexDirection: "row",
    alignItems: "center",
    gap: 4,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderColor: "#F59E0B",
    borderRadius: RADIUS.md,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  pasteUtrBtnActive: {
    backgroundColor: "#ECFDF5",
    borderColor: "#10B981",
  },
  pasteUtrBtnText: {
    fontSize: 12,
    fontWeight: "800",
    color: "#92400E",
  },
  proofPickerRow: {
    marginTop: 2,
  },
  attachProofBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "center",
    gap: 6,
    backgroundColor: "#FFFBEB",
    borderWidth: 1,
    borderStyle: "dashed",
    borderColor: "#D97706",
    borderRadius: RADIUS.md,
    paddingVertical: 10,
  },
  attachProofText: {
    fontSize: 12,
    fontWeight: "700",
    color: "#92400E",
  },
  proofPreviewWrap: {
    flexDirection: "row",
    alignItems: "center",
    gap: 10,
    backgroundColor: "#FFFFFF",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: "#FCD34D",
    padding: 8,
  },
  proofThumb: {
    width: 44,
    height: 44,
    borderRadius: 8,
  },
  proofReadyTitle: {
    fontSize: 12,
    fontWeight: "800",
    color: "#075B49",
  },
  proofReadySub: {
    fontSize: 10,
    color: "#71817B",
  },
  removeProofBtn: {
    padding: 4,
  },
  utrInput: {
    backgroundColor: "#FFFFFF",
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: "#F59E0B",
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 15,
    color: "#17332C",
    fontWeight: "700",
    letterSpacing: 1,
  },
  adminFeeCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADIUS.xl,
    padding: SPACING.lg,
    marginTop: SPACING.md,
    borderWidth: 1,
    borderColor: "rgba(15, 23, 42, 0.08)",
    ...SHADOWS.card,
  },
  adminFeeSub: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    color: COLORS.textMuted,
    marginTop: 4,
    lineHeight: 18,
  },
  adminInput: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADIUS.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    paddingHorizontal: SPACING.md,
    paddingVertical: 10,
    fontSize: 15,
    color: COLORS.text,
    marginTop: 6,
  },
  adminTextArea: {
    minHeight: 70,
    textAlignVertical: "top",
  },
  adminSuccessText: {
    ...TYPOGRAPHY.body,
    fontSize: 13,
    color: "#16A34A",
    fontWeight: "700",
    marginTop: 8,
  },
  adminAuditBtn: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    backgroundColor: "#EEF2FF",
    borderRadius: RADIUS.md,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginTop: 12,
  },
  adminAuditBtnText: {
    ...TYPOGRAPHY.label,
    fontSize: 13,
    color: COLORS.primary,
    fontWeight: "700",
    flex: 1,
    marginLeft: 8,
  },
  quickFeePayCard: {
    backgroundColor: '#F0FDF4',
    borderRadius: RADIUS.lg,
    padding: SPACING.md,
    marginTop: SPACING.sm,
    borderWidth: 1.5,
    borderColor: '#86EFAC',
    ...SHADOWS.card,
  },
  quickFeeHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: SPACING.xs,
  },
  quickFeeIconBox: {
    width: 38,
    height: 38,
    borderRadius: RADIUS.md,
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: '#BBF7D0',
  },
  quickFeeTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#075B49',
  },
  quickFeeSub: {
    fontSize: 11,
    color: '#075B49',
    marginTop: 1,
  },
  quickFeeAmountBadge: {
    backgroundColor: '#059669',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: RADIUS.full,
  },
  quickFeeAmountBadgeText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  quickFeeNotice: {
    fontSize: 11,
    color: '#075B49',
    lineHeight: 16,
    marginBottom: SPACING.sm,
  },
  quickUpiAppRow: {
    flexDirection: 'row',
    gap: 6,
    marginBottom: SPACING.sm,
  },
  quickUpiAppBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#FFFFFF',
    paddingVertical: 7,
    borderRadius: RADIUS.sm,
    borderWidth: 1,
    gap: 4,
  },
  quickUpiAppBtnText: {
    fontSize: 11,
    fontWeight: '700',
  },
  instantPayNowBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#059669',
    paddingVertical: 12,
    borderRadius: RADIUS.md,
    gap: 8,
    ...SHADOWS.card,
  },
  instantPayNowBtnText: {
    fontSize: 13,
    fontWeight: '800',
    color: '#FFFFFF',
  },
});
