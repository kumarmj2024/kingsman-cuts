const API_BASE = '/api';

// App state
const state = {
  cart: [],
  selectedSlot: null,
  selectedDate: new Date().toISOString().split('T')[0],
  isAuthenticated: false,
  userPhone: null,
  userEmail: null,
  userName: null,
  userProfilePicture: null,
  token: null,
  bookings: [],
  services: [],
  availableSlots: [],
  bookedSlots: [],
  capacity: null,
};

// ===== FIREBASE CONFIGURATION =====
// TODO: Replace with your actual Firebase config from Firebase Console
const firebaseConfig = {
  apiKey: "AIzaSyCTyOiZejks1C-hGvwAsUyxrbHCN7W9MP8",
  authDomain: "kingsman-cuts.firebaseapp.com",
  projectId: "kingsman-cuts",
  storageBucket: "kingsman-cuts.firebasestorage.app",
  messagingSenderId: "434891702825",
  appId: "1:434891702825:web:e8608962e313c6c9cc9238"
};

// Initialize Firebase (only if config is provided and firebase is loaded)
let auth = null;
let recaptchaVerifier = null;
let confirmationResult = null;

if (typeof firebase !== 'undefined') {
  try {
    firebase.initializeApp(firebaseConfig);
    auth = firebase.auth();
    console.log('✅ Firebase initialized');
  } catch (error) {
    console.warn('⚠️ Firebase initialization failed:', error.message);
  }
} else {
  console.warn('⚠️ Firebase SDK not loaded');
}

// Admin state
let adminToken = localStorage.getItem('adminToken');
let adminLoggedIn = !!adminToken;

// API Helper
async function apiCall(endpoint, options = {}) {
  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  };

  if (state.token) {
    config.headers['Authorization'] = `Bearer ${state.token}`;
  }

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, config);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }

    return data;
  } catch (error) {
    console.error('API Error:', error);
    throw error;
  }
}

// Admin API Helper
async function adminApiCall(endpoint, options = {}) {
  const config = {
    ...options,
    headers: {
      'Content-Type': 'application/json',
      ...options.headers,
    },
  };

  if (adminToken) {
    config.headers['Authorization'] = `Bearer ${adminToken}`;
  }

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, config);
    const data = await response.json();

    if (!response.ok) {
      throw new Error(data.error || 'Request failed');
    }

    return data;
  } catch (error) {
    console.error('Admin API Error:', error);
    throw error;
  }
}

// Load services from backend
async function loadServices() {
  try {
    state.services = await apiCall('/services');
    renderServices();
  } catch (error) {
    console.error('Failed to load services:', error);
  }
}

// Load AVAILABLE slots from backend
async function loadSlots() {
  try {
    const slots = await apiCall(`/slots?date=${state.selectedDate}`);
    state.availableSlots = slots;

    const capacity = await apiCall(`/bookings/capacity?date=${state.selectedDate}`);
    state.capacity = capacity;

    console.log(`📅 Available slots for ${state.selectedDate}:`, slots);
    console.log(`📊 Capacity: ${capacity.currentBookings}/${capacity.maxBookingsPerDay} bookings`);

    attachInlineSlotPicker();
    attachDrawerSlots();
    updateCapacityDisplay();
  } catch (error) {
    console.error('Failed to load slots:', error);
  }
}

// Refresh slots periodically
function startSlotRefresh() {
  setInterval(async () => {
    const oldCount = state.availableSlots.length;
    await loadSlots();
    const newCount = state.availableSlots.length;

    if (newCount < oldCount) {
      console.log(`⚠️ ${oldCount - newCount} slot(s) just got booked!`);
    }
  }, 10000);
}

// Load user bookings
async function loadBookings() {
  if (!state.isAuthenticated) return;

  try {
    const bookings = await apiCall('/bookings');
    state.bookings = bookings;
    renderBookings();
  } catch (error) {
    console.error('Failed to load bookings:', error);
  }
}

// Local Storage helpers
function saveAuthToStorage() {
  if (state.token && state.userPhone) {
    localStorage.setItem('authToken', state.token);
    localStorage.setItem('userPhone', state.userPhone);
  }
}

function loadAuthFromStorage() {
  const token = localStorage.getItem('authToken');
  const phone = localStorage.getItem('userPhone');

  if (token && phone) {
    state.token = token;
    state.userPhone = phone;
    state.isAuthenticated = true;
    updateAuthUI();
    loadBookings();
  }
}

function clearAuthStorage() {
  localStorage.removeItem('authToken');
  localStorage.removeItem('userPhone');
  state.token = null;
  state.userPhone = null;
  state.isAuthenticated = false;
  state.bookings = [];
}

// SECTION: Helpers
function formatPrice(amount) {
  return `₹${amount.toLocaleString('en-IN')}`;
}

function formatTime12Hour(time24) {
  // Convert 24-hour format (e.g., "15:00") to 12-hour format (e.g., "3:00 PM")
  const [hours, minutes] = time24.split(':');
  let hour = parseInt(hours);
  const ampm = hour >= 12 ? 'PM' : 'AM';

  // Convert to 12-hour format
  if (hour === 0) {
    hour = 12; // Midnight
  } else if (hour > 12) {
    hour = hour - 12;
  }

  return `${hour}:${minutes} ${ampm}`;
}

function calculateCartSummary() {
  let subtotal = 0;
  let duration = 0;
  state.cart.forEach((item) => {
    const service = state.services.find((s) => s.id === item.serviceId);
    if (!service) return;
    subtotal += service.price;
    duration += service.duration;
  });
  return { subtotal, duration };
}


function renderView(targetView) {
  document.querySelectorAll('.view').forEach((v) => v.classList.remove('is-visible'));

  const viewEl = document.getElementById(`view-${targetView}`);
  if (viewEl) {
    viewEl.classList.add('is-visible');
    viewEl.removeAttribute('hidden');
  }

  document.querySelectorAll('.nav-link').forEach((btn) => {
    btn.classList.toggle('is-active', btn.dataset.view === targetView);
  });

  // Handle admin view
  if (targetView === 'admin') {
    const loginRequired = document.getElementById('adminLoginRequired');
    const dashboardContent = document.getElementById('adminDashboardContent');
    const logoutBtn = document.getElementById('adminLogoutBtn');

    if (adminLoggedIn && adminToken) {
      loginRequired.style.display = 'none';
      dashboardContent.style.display = 'block';
      logoutBtn.style.display = 'block';
      loadAdminCustomersAndBookings();
    } else {
      loginRequired.style.display = 'block';
      dashboardContent.style.display = 'none';
      logoutBtn.style.display = 'none';
    }
  }
}

// SECTION: Services rendering
const servicesListEl = document.querySelector('.services-list');
const filterPopularEl = document.getElementById('filterPopular');

function createServiceCard(service) {
  const li = document.createElement('article');
  li.className = 'service-card';
  li.innerHTML = `
    <div class="service-chip-row">
      <span class="chip ${service.popular ? 'hot' : ''}">${service.tag}</span>
      <span class="service-duration">${service.duration} min</span>
    </div>
    <h3 class="service-name">${service.name}</h3>
    <div class="service-meta">
      <span class="service-price">${formatPrice(service.price)}</span>
      <span class="service-rating">${service.rating} rating</span>
    </div>
    <div class="service-footer">
      <span class="service-rating">Approx. ${service.duration} min • Includes basic styling</span>
      <button class="btn btn-outline btn-add" data-service-id="${service.id}">Add to cart</button>
    </div>
  `;
  return li;
}

function renderServices() {
  if (!servicesListEl) return;
  let data = [...state.services];
  if (filterPopularEl?.checked) {
    data.sort((a, b) => Number(b.popular) - Number(a.popular));
  }
  servicesListEl.innerHTML = '';
  data.forEach((service) => {
    servicesListEl.appendChild(createServiceCard(service));
  });
}

// SECTION: Cart rendering
const cartItemsEl = document.getElementById('cartItems');
const cartEmptyStateEl = document.getElementById('cartEmptyState');
const cartSummaryEl = document.getElementById('cartSummary');
const cartCountEl = document.getElementById('cartCount');
const summarySubtotalEl = document.getElementById('summarySubtotal');
const summaryDurationEl = document.getElementById('summaryDuration');
const summaryTotalEl = document.getElementById('summaryTotal');
const proceedToPaymentEl = document.getElementById('proceedToPayment');
const slotSectionEl = document.getElementById('slotSection');
const slotGridEl = document.getElementById('slotGrid');

function renderCart() {
  if (!cartItemsEl) return;

  cartItemsEl.innerHTML = '';

  if (state.cart.length === 0) {
    cartEmptyStateEl?.removeAttribute('hidden');
    cartSummaryEl?.setAttribute('hidden', 'true');
    slotSectionEl?.setAttribute('hidden', 'true');
  } else {
    cartEmptyStateEl?.setAttribute('hidden', 'true');
    cartSummaryEl?.removeAttribute('hidden');
    slotSectionEl?.removeAttribute('hidden');

    state.cart.forEach((item) => {
      const service = state.services.find((s) => s.id === item.serviceId);
      if (!service) return;
      const li = document.createElement('li');
      li.className = 'cart-item';
      li.innerHTML = `
        <div>
          <div class="cart-item-title">${service.name}</div>
          <div class="cart-item-meta">${service.duration} min</div>
        </div>
        <div>
          <div class="cart-item-price">${formatPrice(service.price)}</div>
          <button class="cart-item-remove" data-cart-id="${item.id}">Remove</button>
        </div>
        <div class="cart-item-slot">
          ${item.slot ? `<span class="slot-pill">Slot: ${formatTime12Hour(item.slot)}</span>` : `<span class="slot-pill is-missing">No slot selected</span>`}
        </div>
      `;
      cartItemsEl.appendChild(li);
    });
  }

  cartCountEl.textContent = state.cart.length;

  const { subtotal, duration } = calculateCartSummary();
  summarySubtotalEl.textContent = formatPrice(subtotal);
  summaryDurationEl.textContent = `${duration} min`;
  summaryTotalEl.textContent = formatPrice(subtotal);

  const allHaveSlots = state.cart.length > 0 && state.cart.every((c) => c.slot);
  proceedToPaymentEl.disabled = !allHaveSlots;
}

// SECTION: Slot rendering
function renderSlots(targetGrid, onSelectSlot) {
  if (!targetGrid) return;
  targetGrid.innerHTML = '';

  // Remove any existing slot counter to prevent duplicates
  const existingCounter = targetGrid.parentElement?.querySelector('.slot-counter-message');
  if (existingCounter) {
    existingCounter.remove();
  }

  if (state.availableSlots.length === 0) {
    const msg = document.createElement('p');
    msg.className = 'muted';
    msg.style.padding = '1rem';
    msg.style.textAlign = 'center';
    msg.textContent = '❌ All slots are booked for today. Please try another day.';
    targetGrid.appendChild(msg);
    return;
  }

  state.availableSlots.forEach((slot) => {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'slot-btn';
    btn.textContent = formatTime12Hour(slot); // Display in 12-hour format
    btn.dataset.slot = slot; // Store original 24-hour format
    btn.addEventListener('click', () => onSelectSlot(slot, btn));
    targetGrid.appendChild(btn);
  });

  const counter = document.createElement('p');
  counter.className = 'muted tiny slot-counter-message';
  counter.style.marginTop = '0.5rem';
  counter.style.textAlign = 'center';
  counter.textContent = `✅ ${state.availableSlots.length} slot${state.availableSlots.length !== 1 ? 's' : ''} available today`;
  targetGrid.after(counter);
}

function updateCapacityDisplay() {
  if (!state.capacity) return;

  const { currentBookings, maxBookingsPerDay, remainingCapacity, isFull, utilizationPercent } = state.capacity;

  const capacityWarningEl = document.getElementById('capacityWarning');
  if (capacityWarningEl) {
    capacityWarningEl.innerHTML = '';

    if (isFull) {
      capacityWarningEl.innerHTML = `
        <div class="alert alert-danger" style="padding: 0.75rem; margin: 0.75rem 0; border-radius: 8px; background: rgba(251, 113, 133, 0.15); border: 1px solid rgba(251, 113, 133, 0.3); color: #fb7185;">
          <strong>⚠️ Salon fully booked!</strong> All ${maxBookingsPerDay} slots for today are taken.
        </div>
      `;
    } else if (utilizationPercent >= 80) {
      capacityWarningEl.innerHTML = `
        <div class="alert alert-warning" style="padding: 0.75rem; margin: 0.75rem 0; border-radius: 8px; background: rgba(255, 177, 86, 0.15); border: 1px solid rgba(255, 177, 86, 0.3); color: #ffb156;">
          <strong>⏰ Getting busy!</strong> Only ${remainingCapacity} slot${remainingCapacity !== 1 ? 's' : ''} left.
        </div>
      `;
    }
  }
}

function attachInlineSlotPicker() {
  renderSlots(slotGridEl, (slot, btn) => {
    state.selectedSlot = slot;
    slotGridEl.querySelectorAll('.slot-btn').forEach((b) => b.classList.toggle('is-selected', b === btn));
    state.cart.forEach((item) => {
      item.slot = slot;
    });
    renderCart();
    syncDrawerFromState();
  });
}

// SECTION: Drawer
const cartDrawerEl = document.getElementById('cartDrawer');
const drawerCartItemsEl = document.getElementById('drawerCartItems');
const drawerSubtotalEl = document.getElementById('drawerSubtotal');
const drawerDurationEl = document.getElementById('drawerDuration');
const drawerTotalEl = document.getElementById('drawerTotal');
const goToPaymentEl = document.getElementById('goToPayment');
const drawerSlotGridEl = document.getElementById('drawerSlotGrid');

function syncDrawerFromState() {
  if (!drawerCartItemsEl) return;

  drawerCartItemsEl.innerHTML = '';

  state.cart.forEach((item) => {
    const service = state.services.find((s) => s.id === item.serviceId);
    if (!service) return;
    const li = document.createElement('li');
    li.className = 'cart-item';
    li.innerHTML = `
      <div>
        <div class="cart-item-title">${service.name}</div>
        <div class="cart-item-meta">${service.duration} min</div>
      </div>
      <div>
        <div class="cart-item-price">${formatPrice(service.price)}</div>
      </div>
      <div class="cart-item-slot">
        ${item.slot ? `<span class="slot-pill">Slot: ${formatTime12Hour(item.slot)}</span>` : `<span class="slot-pill is-missing">No slot selected</span>`}
      </div>
    `;
    drawerCartItemsEl.appendChild(li);
  });

  const { subtotal, duration } = calculateCartSummary();
  drawerSubtotalEl.textContent = formatPrice(subtotal);
  drawerDurationEl.textContent = `${duration} min`;
  drawerTotalEl.textContent = formatPrice(subtotal);

  const allHaveSlots = state.cart.length > 0 && state.cart.every((c) => c.slot);
  goToPaymentEl.disabled = !allHaveSlots;
}

function openDrawer() {
  if (!cartDrawerEl) return;
  cartDrawerEl.classList.add('is-open');
  cartDrawerEl.setAttribute('aria-hidden', 'false');
  syncDrawerFromState();
}

function closeDrawer() {
  if (!cartDrawerEl) return;
  cartDrawerEl.classList.remove('is-open');
  cartDrawerEl.setAttribute('aria-hidden', 'true');
}

function attachDrawerSlots() {
  renderSlots(drawerSlotGridEl, (slot, btn) => {
    state.selectedSlot = slot;
    drawerSlotGridEl.querySelectorAll('.slot-btn').forEach((b) => b.classList.toggle('is-selected', b === btn));
    state.cart.forEach((item) => {
      item.slot = slot;
    });
    renderCart();
    syncDrawerFromState();
  });
}

// SECTION: Auth modal
const authModalEl = document.getElementById('authModal');
const authButtonEl = document.getElementById('authButton');
const phoneFormEl = document.getElementById('phoneForm');
const otpFormEl = document.getElementById('otpForm');
const authSuccessEl = document.getElementById('authSuccess');

function showAuthStep(step) {
  // Get admin form
  const adminForm = document.getElementById('adminLoginForm');

  // Hide all forms
  [phoneFormEl, otpFormEl, authSuccessEl, adminForm].forEach((el) => {
    if (!el) return;
    el.classList.remove('is-visible');
    el.setAttribute('hidden', 'true');
    el.style.display = 'none';
  });

  // Show the target form
  let target;
  if (step === 'phone') target = phoneFormEl;
  if (step === 'otp') target = otpFormEl;
  if (step === 'success') target = authSuccessEl;
  if (step === 'admin') target = adminForm;

  if (target) {
    target.classList.add('is-visible');
    target.removeAttribute('hidden');
    target.style.display = 'block';
  }
}

function openAuthModal() {
  if (!authModalEl) return;
  authModalEl.classList.add('is-open');
  authModalEl.setAttribute('aria-hidden', 'false');
  showAuthStep('phone');

  // Initialize Google Button
  setTimeout(() => {
    if (typeof initGoogleButton === 'function') {
      initGoogleButton();
    }
  }, 100);
}

function closeAuthModal() {
  if (!authModalEl) return;
  authModalEl.classList.remove('is-open');
  authModalEl.setAttribute('aria-hidden', 'true');
}

function updateAuthUI() {
  if (!authButtonEl) return;
  if (state.isAuthenticated) {
    if (state.userName) {
      authButtonEl.textContent = state.userName.split(' ')[0]; // First name
    } else if (state.userEmail) {
      authButtonEl.textContent = state.userEmail.split('@')[0];
    } else if (state.userPhone) {
      const lastDigits = state.userPhone.slice(-4);
      authButtonEl.textContent = `+91 •••• ${lastDigits}`;
    } else {
      authButtonEl.textContent = 'My Account';
    }
  } else {
    authButtonEl.textContent = 'Sign in';
  }
}

// ===== GOOGLE SIGN-IN HANDLER =====
const googleSignInButton = document.getElementById('googleSignInButton');
googleSignInButton?.addEventListener('click', async () => {
  try {
    googleSignInButton.disabled = true;
    googleSignInButton.textContent = 'Signing in...';

    if (!auth) {
      throw new Error('Firebase not initialized');
    }

    // Create Google provider
    const provider = new firebase.auth.GoogleAuthProvider();
    provider.addScope('email');
    provider.addScope('profile');

    // Sign in with popup
    const result = await auth.signInWithPopup(provider);
    const user = result.user;

    console.log('✅ Google Sign-In successful:', user.email);

    // Get Firebase ID token
    const idToken = await user.getIdToken();

    // Send to backend for verification
    const backendResult = await apiCall('/auth/verify-firebase', {
      method: 'POST',
      body: JSON.stringify({
        idToken,
        phone: user.phoneNumber || `google_${user.uid.slice(0, 10)}`,
        email: user.email,
        name: user.displayName,
        photoURL: user.photoURL
      })
    });

    // Save auth state
    state.token = backendResult.token;
    state.isAuthenticated = true;
    state.userPhone = backendResult.user.phone;
    state.userName = backendResult.user.name || user.displayName;
    state.userEmail = user.email;

    saveAuthToStorage();
    showAuthStep('success');
    updateAuthUI();
    loadBookings();

    setTimeout(closeAuthModal, 1500);

  } catch (error) {
    console.error('Google Sign-In Error:', error);

    let errorMessage = 'Failed to sign in with Google. ';
    if (error.code === 'auth/popup-closed-by-user') {
      errorMessage = 'Sign-in cancelled.';
    } else if (error.code === 'auth/popup-blocked') {
      errorMessage = 'Popup was blocked. Please allow popups for this site.';
    } else {
      errorMessage += error.message;
    }

    alert(errorMessage);
  } finally {
    googleSignInButton.disabled = false;
    googleSignInButton.innerHTML = `
      <svg width="18" height="18" viewBox="0 0 18 18" fill="none" xmlns="http://www.w3.org/2000/svg">
        <path d="M17.64 9.2c0-.637-.057-1.251-.164-1.84H9v3.481h4.844c-.209 1.125-.843 2.078-1.796 2.717v2.258h2.908c1.702-1.567 2.684-3.875 2.684-6.615z" fill="#4285F4"/>
        <path d="M9 18c2.43 0 4.467-.806 5.956-2.184l-2.908-2.258c-.806.54-1.837.86-3.048.86-2.344 0-4.328-1.584-5.036-3.711H.957v2.332C2.438 15.983 5.482 18 9 18z" fill="#34A853"/>
        <path d="M3.964 10.707c-.18-.54-.282-1.117-.282-1.707 0-.593.102-1.17.282-1.709V4.958H.957C.347 6.173 0 7.548 0 9c0 1.452.348 2.827.957 4.042l3.007-2.335z" fill="#FBBC05"/>
        <path d="M9 3.58c1.321 0 2.508.454 3.44 1.345l2.582-2.58C13.463.891 11.426 0 9 0 5.482 0 2.438 2.017.957 4.958L3.964 7.29C4.672 5.163 6.656 3.58 9 3.58z" fill="#EA4335"/>
      </svg>
      Continue with Google
    `;
  }
});

// ===== PHONE OTP HANDLER =====
// Send OTP
phoneFormEl?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const input = document.getElementById('phoneInput');
  const value = input.value.trim();

  if (!/^\d{10}$/.test(value)) {
    alert('Please enter a valid 10-digit phone number');
    input.focus();
    return;
  }

  try {
    const sendBtn = document.getElementById('sendCodeButton');
    sendBtn.disabled = true;
    sendBtn.textContent = 'Sending...';

    state.userPhone = value;
    const fullPhone = `+91${value}`; // India country code

    // Clear existing reCAPTCHA if present
    if (recaptchaVerifier) {
      try {
        recaptchaVerifier.clear();
      } catch (e) {
        console.warn('Error clearing reCAPTCHA:', e);
      }
      recaptchaVerifier = null;
    }

    // Initialize fresh reCAPTCHA
    if (auth) {
      recaptchaVerifier = new firebase.auth.RecaptchaVerifier('recaptcha-container', {
        'size': 'invisible', // Changed back to invisible for better UX
        'callback': (response) => {
          console.log('✅ reCAPTCHA solved');
        },
        'expired-callback': () => {
          console.warn('⚠️ reCAPTCHA expired');
        }
      });

      // Render the reCAPTCHA widget
      await recaptchaVerifier.render();
      console.log('✅ reCAPTCHA rendered');

      // Send OTP via Firebase
      confirmationResult = await auth.signInWithPhoneNumber(fullPhone, recaptchaVerifier);
      console.log('✅ OTP sent via Firebase');
      showAuthStep('otp');
    } else {
      throw new Error('Firebase not initialized');
    }
  } catch (error) {
    console.error('Firebase OTP Error:', error);

    // More user-friendly error messages
    let errorMessage = 'Failed to send OTP. ';
    if (error.code === 'auth/too-many-requests') {
      errorMessage += 'Too many attempts. Please try again later.';
    } else if (error.code === 'auth/invalid-phone-number') {
      errorMessage += 'Invalid phone number format.';
    } else {
      errorMessage += error.message;
    }

    alert(errorMessage);

    // Clear reCAPTCHA on error
    if (recaptchaVerifier) {
      try {
        recaptchaVerifier.clear();
      } catch (e) {
        console.warn('Error clearing reCAPTCHA:', e);
      }
      recaptchaVerifier = null;
    }
  } finally {
    const sendBtn = document.getElementById('sendCodeButton');
    sendBtn.disabled = false;
    sendBtn.textContent = 'Send code';
  }
});

// Verify OTP
otpFormEl?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const otpBoxes = document.querySelectorAll('.otp-box');
  const otp = Array.from(otpBoxes).map(box => box.value).join('');

  if (otp.length !== 6) {
    alert('Please enter the complete 6-digit code');
    return;
  }

  try {
    const verifyBtn = document.getElementById('verifyCodeButton');
    verifyBtn.disabled = true;
    verifyBtn.textContent = 'Verifying...';

    // Verify OTP with Firebase
    if (confirmationResult && auth) {
      const result = await confirmationResult.confirm(otp);
      const user = result.user;

      // Get Firebase ID token
      const idToken = await user.getIdToken();
      console.log('✅ Firebase OTP verified');

      // Send token to backend for verification and user creation
      const backendResult = await apiCall('/auth/verify-firebase', {
        method: 'POST',
        body: JSON.stringify({
          idToken,
          phone: state.userPhone
        })
      });

      // Save auth state
      state.token = backendResult.token;
      state.isAuthenticated = true;
      state.userPhone = backendResult.user.phone;
      state.userName = backendResult.user.name;

      saveAuthToStorage();
      showAuthStep('success');
      updateAuthUI();
      loadBookings();

      // Close modal after delay
      setTimeout(closeAuthModal, 1500);
    } else {
      throw new Error('No confirmation result available');
    }
  } catch (error) {
    console.error('OTP Verification Error:', error);
    alert('Invalid OTP. Please try again.');
    otpBoxes.forEach(box => box.value = '');
    otpBoxes[0]?.focus();
  } finally {
    const verifyBtn = document.getElementById('verifyCodeButton');
    verifyBtn.disabled = false;
    verifyBtn.textContent = 'Verify & continue';
  }
});

// OTP input auto-focus
document.querySelectorAll('.otp-box').forEach((box, index, boxes) => {
  box.addEventListener('input', (e) => {
    if (e.target.value && index < boxes.length - 1) {
      boxes[index + 1].focus();
    }
  });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Backspace' && !e.target.value && index > 0) {
      boxes[index - 1].focus();
    }
  });
});

// Resend OTP
const resendBtn = document.getElementById('resendCodeButton');
resendBtn?.addEventListener('click', async () => {
  try {
    resendBtn.disabled = true;
    resendBtn.textContent = 'Resending...';

    await apiCall('/auth/send-otp', {
      method: 'POST',
      body: JSON.stringify({ phone: state.userPhone }),
    });

    alert('OTP resent successfully');
  } catch (error) {
    alert('Failed to resend OTP');
  } finally {
    resendBtn.disabled = false;
    resendBtn.textContent = 'Resend code';
  }
});

// Sign in dropdown toggle
const signinMenu = document.getElementById('signinMenu');
const signinCustomerBtn = document.getElementById('signinCustomer');
const signinAdminBtn = document.getElementById('signinAdmin');

authButtonEl?.addEventListener('click', (e) => {
  e.stopPropagation();

  if (state.isAuthenticated) {
    // If logged in as customer, show logout confirmation
    if (confirm('Do you want to logout?')) {
      clearAuthStorage();
      updateAuthUI();
      renderBookings();
      state.cart = [];
      renderCart();
    }
  } else {
    // Toggle dropdown menu
    if (signinMenu) {
      const isHidden = signinMenu.hasAttribute('hidden');
      if (isHidden) {
        signinMenu.removeAttribute('hidden');
      } else {
        signinMenu.setAttribute('hidden', 'true');
      }
    }
  }
});

// Customer sign in option
signinCustomerBtn?.addEventListener('click', () => {
  signinMenu?.setAttribute('hidden', 'true');
  openAuthModal();
});

// Admin sign in option
signinAdminBtn?.addEventListener('click', () => {
  signinMenu?.setAttribute('hidden', 'true');
  const adminModal = document.getElementById('adminModal');
  if (adminModal) {
    adminModal.classList.add('is-open');
    adminModal.setAttribute('aria-hidden', 'false');
  }
  const usernameField = document.getElementById('adminUsername');
  if (usernameField) {
    setTimeout(() => usernameField.focus(), 100);
  }
});

// Close dropdown when clicking outside
document.addEventListener('click', (e) => {
  const signinDropdown = document.getElementById('signinDropdown');
  if (signinDropdown && !signinDropdown.contains(e.target)) {
    signinMenu?.setAttribute('hidden', 'true');
  }
});

document.querySelectorAll('#authModal [data-close-modal]').forEach((el) => el.addEventListener('click', closeAuthModal));

// Close admin modal handlers
const adminModalEl = document.getElementById('adminModal');
function closeAdminModal() {
  if (!adminModalEl) return;
  adminModalEl.classList.remove('is-open');
  adminModalEl.setAttribute('aria-hidden', 'true');
}
document.querySelectorAll('#adminModal [data-close-modal]').forEach((el) => el.addEventListener('click', closeAdminModal));

// SECTION: Navigation
document.querySelectorAll('.nav-link').forEach((btn) => {
  btn.addEventListener('click', () => {
    const view = btn.dataset.view;
    if (!view) return;
    renderView(view);
  });
});

document.querySelectorAll('.hero-actions .btn').forEach((btn) => {
  const target = btn.dataset.view;
  if (!target) return;
  btn.addEventListener('click', () => {
    renderView(target);
  });
});

// SECTION: Add to cart
servicesListEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('.btn-add');
  if (!btn) return;
  const id = btn.dataset.serviceId;
  const service = state.services.find((s) => s.id === id);
  if (!service) return;

  const cartItem = {
    id: `${id}-${Date.now()}`,
    serviceId: id,
    slot: null,
  };
  state.cart.push(cartItem);
  renderCart();
  syncDrawerFromState();
});

// Remove from cart
cartItemsEl?.addEventListener('click', (e) => {
  const btn = e.target.closest('.cart-item-remove');
  if (!btn) return;
  const id = btn.dataset.cartId;
  state.cart = state.cart.filter((item) => item.id !== id);
  renderCart();
  syncDrawerFromState();
});

// SECTION: Drawer open/close
const cartButtonEl = document.getElementById('cartButton');
cartButtonEl?.addEventListener('click', () => {
  if (state.cart.length === 0) return;
  openDrawer();
});

document.querySelectorAll('[data-close-drawer]').forEach((el) => el.addEventListener('click', closeDrawer));

proceedToPaymentEl?.addEventListener('click', () => {
  console.log('🎯 Proceed to payment clicked');
  if (!state.isAuthenticated) {
    closeDrawer();
    openAuthModal();
    return;
  }
  openDrawer();
});

// SECTION: Drawer steps
const drawerTabs = document.querySelectorAll('.drawer-tabs .tab');
const stepCartEl = document.getElementById('step-cart');
const stepPaymentEl = document.getElementById('step-payment');

function setDrawerStep(step) {
  drawerTabs.forEach((tab) => {
    const isCart = tab.dataset.step === 'cart';
    const isPayment = tab.dataset.step === 'payment';
    tab.classList.toggle('is-active', (step === 'cart' && isCart) || (step === 'payment' && isPayment));
    tab.setAttribute('aria-selected', (step === 'cart' && isCart) || (step === 'payment' && isPayment) ? 'true' : 'false');
  });

  stepCartEl.classList.toggle('is-visible', step === 'cart');
  stepPaymentEl.classList.toggle('is-visible', step === 'payment');
}

drawerTabs.forEach((tab) => {
  tab.addEventListener('click', () => {
    const step = tab.dataset.step;
    if (!step) return;
    setDrawerStep(step);
  });
});

goToPaymentEl?.addEventListener('click', () => {
  setDrawerStep('payment');
});

// SECTION: Payment + bookings
const paymentFormEl = document.getElementById('paymentForm');
const paymentSuccessEl = document.getElementById('paymentSuccess');
const viewMyBookingsBtn = document.getElementById('viewMyBookings');
const bookingsListEl = document.getElementById('bookingsList');
const bookingsEmptyEl = document.getElementById('bookingsEmpty');

function renderBookings() {
  if (!bookingsListEl) return;
  bookingsListEl.innerHTML = '';

  if (state.bookings.length === 0) {
    bookingsEmptyEl?.removeAttribute('hidden');
    return;
  }
  bookingsEmptyEl?.setAttribute('hidden', 'true');

  state.bookings.forEach((booking) => {
    const li = document.createElement('li');
    li.className = 'booking-item';
    const date = new Date(booking.createdAt).toLocaleString('en-IN', {
      dateStyle: 'medium',
      timeStyle: 'short',
    });
    const serviceNames = booking.services.map((item) => item.name || 'Service').join(', ');

    const serviceTypeLabel = booking.serviceType === 'at-home' ? '📍 At-home' : '🏢 In-salon';
    const paymentLabel = booking.paymentMethod === 'online' ? '💳 Paid Online' : '🏢 Pay at Salon';
    const addressLine = booking.deliveryAddress
      ? `<div class="booking-meta" style="color: var(--color-text-soft); font-size: 0.85rem;">📮 ${booking.deliveryAddress}</div>`
      : '';

    const bookingDate = new Date(`${booking.dateString}T${booking.slot}:00`);
    const whatsappTime = new Date(bookingDate.getTime() - 60 * 60 * 1000);
    const smsTime = new Date(bookingDate.getTime() - 10 * 60 * 1000);
    const notificationInfo = `
      <div class="booking-meta" style="color: var(--color-text-soft); font-size: 0.8rem; margin-top: 0.5rem;">
        🔔 Notifications:
        <br>📱 WhatsApp at ${whatsappTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
        <br>📨 SMS at ${smsTime.toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' })}
      </div>
    `;

    li.innerHTML = `
      <div class="booking-bullet"></div>
      <h3 class="booking-title">${serviceNames}</h3>
      <div class="booking-meta">${date} • Slot ${booking.slot} • ${formatPrice(booking.total)} • ${serviceTypeLabel} • ${paymentLabel}</div>
      ${addressLine}
      ${notificationInfo}
    `;
    bookingsListEl.appendChild(li);
  });
}

paymentFormEl?.addEventListener('submit', async (e) => {
  e.preventDefault();

  if (!state.isAuthenticated) {
    openAuthModal();
    return;
  }

  const { subtotal } = calculateCartSummary();
  if (state.cart.length === 0 || subtotal === 0) return;

  const slot = state.cart[0].slot || state.selectedSlot || 'N/A';

  const existingBookingToday = state.bookings.find(b => b.dateString === state.selectedDate);
  if (existingBookingToday) {
    alert(`❌ You already have a booking on ${state.selectedDate} at ${existingBookingToday.slot}.`);
    return;
  }

  // Always use 'at-salon' payment method
  const paymentMethod = 'at-salon';

  try {
    const payBtn = document.getElementById('payNow');
    payBtn.disabled = true;
    payBtn.textContent = 'Processing...';

    const bookingServices = state.cart.map(item => {
      const service = state.services.find(s => s.id === item.serviceId);
      return {
        serviceId: item.serviceId,
        name: service.name,
        price: service.price,
        duration: service.duration,
      };
    });

    await apiCall('/bookings', {
      method: 'POST',
      body: JSON.stringify({
        services: bookingServices,
        slot,
        total: subtotal,
        dateString: state.selectedDate,
        serviceType: 'in-salon',
        paymentMethod: paymentMethod,
      }),
    });

    // Show success state
    paymentFormEl.style.display = 'none';
    paymentSuccessEl?.removeAttribute('hidden');
    paymentSuccessEl?.classList.add('is-visible');

    // Clear cart and reload slots/bookings
    state.cart = [];
    state.selectedSlot = null;
    renderCart();
    syncDrawerFromState();
    await loadSlots();
    await loadBookings();

    console.log('✅ Booking created successfully!');

  } catch (error) {
    console.error('Booking failed:', error);
    alert(`❌ Booking failed: ${error.message}`);
  } finally {
    const payBtn = document.getElementById('payNow');
    if (payBtn) {
      payBtn.disabled = false;
      payBtn.textContent = 'Pay Now';
    }
  }
});

// View my bookings button
viewMyBookingsBtn?.addEventListener('click', () => {
  closeDrawer();
  paymentFormEl.style.display = 'block';
  paymentSuccessEl?.setAttribute('hidden', 'true');
  paymentSuccessEl?.classList.remove('is-visible');
  setDrawerStep('cart');
  renderView('bookings');
});

// SECTION: At-home service toggle (Removed)

// SECTION: Date picker
const datePickerEl = document.getElementById('datePicker');

function initDatePicker() {
  if (!datePickerEl) return;

  // Set min date to today
  const today = new Date().toISOString().split('T')[0];
  datePickerEl.min = today;
  datePickerEl.value = state.selectedDate;

  // Set max date to 30 days from now
  const maxDate = new Date();
  maxDate.setDate(maxDate.getDate() + 30);
  datePickerEl.max = maxDate.toISOString().split('T')[0];
}

datePickerEl?.addEventListener('change', async (e) => {
  state.selectedDate = e.target.value;
  console.log(`📅 Date changed to: ${state.selectedDate}`);

  // Clear selected slots when date changes
  state.selectedSlot = null;
  state.cart.forEach(item => {
    item.slot = null;
  });

  await loadSlots();
  renderCart();
  syncDrawerFromState();
});

// SECTION: Admin Dashboard
const adminLoginForm = document.getElementById('adminLoginForm');
const adminLogoutBtn = document.getElementById('adminLogoutBtn');
const adminCustomersList = document.getElementById('adminCustomersList');
const adminBookingsList = document.getElementById('adminBookingsList');
const adminTotalRevenue = document.getElementById('adminTotalRevenue');
const adminTotalBookings = document.getElementById('adminTotalBookings');
const adminTotalCustomers = document.getElementById('adminTotalCustomers');

// Admin login button (in access required section)
const adminLoginBtn = document.getElementById('showAdminLoginBtn');
if (adminLoginBtn) {
  adminLoginBtn.addEventListener('click', () => {
    console.log('🔐 Admin login button clicked');
    const adminModal = document.getElementById('adminModal');
    if (adminModal) {
      adminModal.classList.add('is-open');
      adminModal.setAttribute('aria-hidden', 'false');
    }
    const usernameField = document.getElementById('adminUsername');
    if (usernameField) {
      setTimeout(() => usernameField.focus(), 100);
    }
  });
}


// Admin login
adminLoginForm?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const username = document.getElementById('adminUsername')?.value?.trim();
  const password = document.getElementById('adminPassword')?.value?.trim();

  if (!username || !password) {
    alert('Please enter username and password');
    return;
  }

  try {
    const loginBtn = adminLoginForm.querySelector('button[type="submit"]');
    loginBtn.disabled = true;
    loginBtn.textContent = 'Logging in...';

    const result = await apiCall('/admin/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });

    adminToken = result.token;
    adminLoggedIn = true;
    localStorage.setItem('adminToken', adminToken);

    console.log('✅ Admin logged in successfully');

    // Close the admin modal
    closeAdminModal();

    // Hide the admin login form
    if (adminLoginForm) {
      adminLoginForm.style.display = 'none';
      adminLoginForm.classList.remove('is-visible');
    }

    renderView('admin');


  } catch (error) {
    console.error('Admin login failed:', error);
    alert(`❌ Login failed: ${error.message}`);
  } finally {
    const loginBtn = adminLoginForm.querySelector('button[type="submit"]');
    if (loginBtn) {
      loginBtn.disabled = false;
      loginBtn.textContent = 'Login';
    }
  }
});

// SECTION: Administration
// adminToken and adminLoggedIn are declared at the top of the file
let adminCustomersData = []; // Store customers for client-side filtering

// Admin logout
adminLogoutBtn?.addEventListener('click', () => {
  if (confirm('Are you sure you want to logout?')) {
    adminToken = null;
    adminLoggedIn = false;
    localStorage.removeItem('adminToken');
    console.log('✅ Admin logged out');
    renderView('admin');
  }
});

// Load admin customers and bookings
async function loadAdminCustomersAndBookings(silent = false) {
  if (!adminLoggedIn || !adminToken) return;

  const loadingState = document.getElementById('adminLoadingState');
  const errorState = document.getElementById('adminErrorState');
  const mainContent = document.getElementById('adminMainContent');

  try {
    // Show loading (unless silent refresh)
    if (!silent) {
      if (loadingState) loadingState.style.display = 'block';
      if (errorState) errorState.style.display = 'none';
      if (mainContent) mainContent.style.display = 'none';
    }

    console.log('📊 Loading admin data...');

    // Load customers and bookings in parallel
    const [customers, bookings] = await Promise.all([
      adminApiCall('/admin/customers'),
      adminApiCall('/admin/bookings')
    ]);

    console.log(`✅ Loaded ${customers.length} customers, ${bookings.length} bookings`);

    // Store globally for filtering
    adminCustomersData = customers || [];

    // Render data
    renderAdminCustomers(adminCustomersData);
    renderAdminBookings(bookings);
    // Link: Update stats
    updateAdminStats(customers, bookings);

    // Load analytics
    loadAnalytics();

    // Load VIP callbacks (if available)
    if (typeof loadVIPCallbacks === 'function') {
      loadVIPCallbacks();
    }

    // Load booking toggle status
    loadBookingStatus();

    // Update last updated time
    const lastUpdated = document.getElementById('adminLastUpdated');
    if (lastUpdated) {
      const now = new Date();
      lastUpdated.textContent = now.toLocaleTimeString('en-IN', {
        hour: '2-digit',
        minute: '2-digit'
      });
    }

    // Show main content
    if (loadingState) loadingState.style.display = 'none';
    if (mainContent) mainContent.style.display = 'block';

  } catch (error) {
    console.error('Failed to load admin data:', error);

    // Show error state (unless silent)
    if (!silent) {
      if (loadingState) loadingState.style.display = 'none';
      if (errorState) {
        errorState.style.display = 'block';
        const errorMsg = document.getElementById('adminErrorMessage');
        if (errorMsg) {
          errorMsg.textContent = error.message || 'Failed to load admin data. Please try again.';
        }
      }
    }

    // If unauthorized, logout admin
    if (error.message.includes('Unauthorized') || error.message.includes('401') || error.message.includes('403')) {
      adminToken = null;
      adminLoggedIn = false;
      localStorage.removeItem('adminToken');
      setTimeout(() => renderView('admin'), 2000);
    }
  }
}

// Booking Toggle Functions
async function loadBookingStatus() {
  try {
    const token = adminToken || localStorage.getItem('adminToken');
    const response = await fetch('/api/admin/booking-status', {
      headers: { 'Authorization': `Bearer ${token}` }
    });
    const data = await response.json();

    const btn = document.getElementById('bookingToggleBtn');
    const text = document.getElementById('bookingToggleText');

    if (data.accepting) {
      btn.style.background = 'linear-gradient(135deg, #10b981, #059669)';
      btn.style.border = '2px solid #10b981';
      text.textContent = '✅ ACCEPTING BOOKINGS';
    } else {
      btn.style.background = 'linear-gradient(135deg, #ef4444, #dc2626)';
      btn.style.border = '2px solid #ef4444';
      text.textContent = '🚫 BOOKINGS CLOSED';
    }

    btn.dataset.accepting = data.accepting;
  } catch (error) {
    console.error('Failed to load booking status:', error);
    document.getElementById('bookingToggleText').textContent = 'ERROR';
  }
}

async function toggleBookingAcceptance() {
  const btn = document.getElementById('bookingToggleBtn');
  const currentStatus = btn.dataset.accepting === 'true';
  const newStatus = !currentStatus;

  btn.disabled = true;
  document.getElementById('bookingToggleText').textContent = 'UPDATING...';

  try {
    const token = adminToken || localStorage.getItem('adminToken');
    const response = await fetch('/api/admin/toggle-bookings', {
      method: 'PATCH',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ accepting: newStatus })
    });

    if (!response.ok) throw new Error('Toggle failed');

    await loadBookingStatus();
    alert(newStatus ? '✅ Online bookings are now ENABLED' : '🚫 Online bookings are now CLOSED');
  } catch (error) {
    alert('Failed to toggle bookings. Please try again.');
    console.error('Toggle error:', error);
    await loadBookingStatus();
  } finally {
    btn.disabled = false;
  }
}


function renderAdminCustomers(customers) {
  const customersList = document.getElementById('adminCustomersList');
  if (!customersList) return;

  customersList.innerHTML = '';

  if (!customers || customers.length === 0) {
    customersList.innerHTML = '<p class="muted" style="padding: 1rem;">No customers found.</p>';
    return;
  }

  customers.forEach(customer => {
    const li = document.createElement('li');
    li.style.cssText = 'display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; cursor: pointer;';

    const joinedDate = customer.joinedAt || customer.createdAt;
    const bookingsCount = customer.totalBookings || 0;

    li.innerHTML = `
      <div style="flex: 1; min-width: 200px;">
        <div style="font-weight: 600; margin-bottom: 0.25rem;">📱 ${customer.phone || 'N/A'}</div>
        <div style="font-size: 0.85rem; color: var(--color-text-muted); margin-bottom: 0.5rem;">
          Joined: ${joinedDate ? new Date(joinedDate).toLocaleDateString('en-IN') : 'N/A'}
        </div>
        <div style="display: flex; gap: 0.5rem;">
           <a href="tel:${customer.phone}" class="btn btn-outline" style="padding: 0.2rem 0.6rem; font-size: 0.75rem; min-height: auto;" onclick="event.stopPropagation()">📞 Call</a>
           <a href="https://wa.me/91${customer.phone?.replace(/\D/g, '')}" target="_blank" class="btn btn-outline" style="padding: 0.2rem 0.6rem; font-size: 0.75rem; min-height: auto;" onclick="event.stopPropagation()">💬 WhatsApp</a>
        </div>
      </div>
      <div style="text-align: right;">
        <div style="display: inline-block; padding: 0.25rem 0.75rem; border-radius: var(--radius-pill); background: var(--color-accent-soft); color: var(--color-accent); font-size: 0.85rem; font-weight: 600;">
          ${bookingsCount} booking${bookingsCount !== 1 ? 's' : ''}
        </div>
      </div>
    `;

    // Make customer clickable
    li.addEventListener('click', () => openCustomerNotes(customer));

    customersList.appendChild(li);
  });
}

function renderAdminBookings(bookings) {
  const bookingsList = document.getElementById('adminBookingsList');
  if (!bookingsList) return;

  bookingsList.innerHTML = '';

  if (!bookings || bookings.length === 0) {
    bookingsList.innerHTML = '<p class="muted" style="padding: 1rem;">No bookings found.</p>';
    return;
  }

  // Sort by date (newest first)
  const sortedBookings = [...bookings].sort((a, b) =>
    new Date(b.createdAt) - new Date(a.createdAt)
  );

  sortedBookings.forEach(booking => {
    const li = document.createElement('li');

    const serviceNames = booking.services?.map(s => s.name).join(', ') || 'N/A';
    const serviceType = booking.serviceType === 'at-home' ? '📍 At-home' : '🏢 In-salon';
    const paymentStatus = booking.paymentMethod === 'online' ? '💳  Paid Online' : '🏢 Pay at Salon';
    const customerPhone = booking.userId?.phone || 'N/A';

    // Status badge color
    let statusColor = 'var(--color-text-muted)';
    let statusBg = 'rgba(255, 255, 255, 0.05)';
    if (booking.status === 'confirmed') {
      statusColor = 'var(--color-success)';
      statusBg = 'rgba(74, 222, 128, 0.1)';
    } else if (booking.status === 'cancelled') {
      statusColor = 'var(--color-danger)';
      statusBg = 'rgba(251, 113, 133, 0.1)';
    }

    // Action buttons based on status
    let actionButtons = '';
    if (booking.status === 'pending') {
      actionButtons += `<button class="btn-action btn-confirm" data-id="${booking._id}" title="Confirm booking">✓ Confirm</button>`;
    }
    if (booking.status !== 'cancelled' && booking.status !== 'completed') {
      actionButtons += `<button class="btn-action btn-cancel" data-id="${booking._id}" title="Cancel booking">✕ Cancel</button>`;
    }
    if (booking.status === 'confirmed') {
      actionButtons += `<button class="btn-action btn-reschedule" data-id="${booking._id}" title="Reschedule booking">📅 Reschedule</button>`;
    }
    actionButtons += `<button class="btn-action btn-details" data-id="${booking._id}" title="View details">ℹ Details</button>`;

    li.innerHTML = `
      <div style="display: flex; justify-content: space-between; align-items: start; margin-bottom: 0.5rem;">
        <div style="font-weight: 600; color: var(--color-accent);">#${booking._id?.slice(-6) || 'N/A'}</div>
        <div style="display: inline-block; padding: 0.2rem 0.6rem; border-radius: var(--radius-pill); background: ${statusBg}; color: ${statusColor}; font-size: 0.75rem; text-transform: capitalize;">
          ${booking.status || 'pending'}
        </div>
      </div>
      <div style="margin-bottom: 0.5rem;">
        <div style="font-size: 0.9rem; color: var(--color-text-main); margin-bottom: 0.25rem;">${serviceNames}</div>
        <div style="font-size: 0.85rem; color: var(--color-text-soft);">📱 ${customerPhone}</div>
      </div>
      <div style="display: flex; justify-content: space-between; align-items: center; flex-wrap: wrap; gap: 0.5rem; font-size: 0.85rem; color: var(--color-text-muted); margin-bottom: 0.75rem;">
        <div>
          ${booking.dateString || 'N/A'} • Slot ${booking.slot || 'N/A'}<br/>
          ${serviceType} • ${paymentStatus}
        </div>
        <div style="font-weight: 600; font-size: 1rem; color: var(--color-text-main);">
          ${formatPrice(booking.total || 0)}
        </div>
      </div>
      <div class="booking-actions" style="display: flex; gap: 0.5rem; flex-wrap: wrap; padding-top: 0.75rem; border-top: 1px solid var(--color-border-subtle);">
        ${actionButtons}
      </div>
    `;

    // Store booking data on the element for later use
    li.dataset.bookingData = JSON.stringify(booking);

    bookingsList.appendChild(li);
  });
}

function updateAdminStats(customers, bookings) {
  const totalCustomersEl = document.getElementById('totalCustomers');
  const totalBookingsEl = document.getElementById('totalBookings');
  const todayBookingsEl = document.getElementById('todayBookings');

  // Total customers
  if (totalCustomersEl) {
    totalCustomersEl.textContent = customers?.length || 0;
  }

  // Total bookings
  if (totalBookingsEl) {
    totalBookingsEl.textContent = bookings?.length || 0;
  }

  // Today's bookings
  if (todayBookingsEl) {
    const today = new Date().toISOString().split('T')[0];
    const todayBookings = bookings?.filter(b => b.dateString === today && b.status === 'confirmed') || [];
    todayBookingsEl.textContent = todayBookings.length;
  }
}

// SECTION: Filter popular toggle
filterPopularEl?.addEventListener('change', () => {
  renderServices();
});

// SECTION: Admin Booking Actions

// Confirm booking
async function confirmBooking(bookingId) {
  if (!confirm('Confirm this booking?')) return;

  try {
    await adminApiCall(`/admin/bookings/${bookingId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'confirmed' })
    });

    console.log('✅ Booking confirmed');
    loadAdminCustomersAndBookings();
  } catch (error) {
    alert(`Failed to confirm booking: ${error.message}`);
  }
}

// Cancel booking with reason
let currentCancelBookingId = null;

function openCancelModal(bookingId) {
  currentCancelBookingId = bookingId;
  const modal = document.getElementById('cancelModal');
  const reasonTextarea = document.getElementById('cancelReason');

  if (modal && reasonTextarea) {
    reasonTextarea.value = '';
    modal.classList.add('is-open');
    modal.setAttribute('aria-hidden', 'false');
    setTimeout(() => reasonTextarea.focus(), 100);
  }
}

async function cancelBooking() {
  if (!currentCancelBookingId) return;

  const reason = document.getElementById('cancelReason')?.value.trim();

  if (!reason) {
    alert('Please provide a cancellation reason');
    return;
  }

  try {
    await adminApiCall(`/admin/bookings/${currentCancelBookingId}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status: 'cancelled', reason })
    });

    console.log('✅ Booking cancelled');

    // Close modal
    const modal = document.getElementById('cancelModal');
    if (modal) {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
    }

    currentCancelBookingId = null;
    loadAdminCustomersAndBookings();
  } catch (error) {
    alert(`Failed to cancel booking: ${error.message}`);
  }
}

// View booking details
function showBookingDetails(bookingId) {
  const bookingsList = document.getElementById('adminBookingsList');
  const bookingItem = Array.from(bookingsList.children).find(
    li => li.querySelector(`[data-id="${bookingId}"]`)
  );

  if (!bookingItem) return;

  const booking = JSON.parse(bookingItem.dataset.bookingData);
  const modal = document.getElementById('bookingDetailsModal');
  const content = document.getElementById('bookingDetailsContent');

  if (!modal || !content) return;

  const servicesList = booking.services?.map(s =>
    `<div style="display: flex; justify-content: space-between; padding: 0.5rem 0; border-bottom: 1px solid var(--color-border-subtle);">
      <span>${s.name}</span>
      <span style="font-weight: 600;">${formatPrice(s.price)}</span>
    </div>`
  ).join('') || '<p class="muted">No services</p>';

  content.innerHTML = `
    <div style="display: grid; gap: 1.5rem;">
      <div>
        <h3 style="margin: 0 0 0.75rem; font-size: 1rem; color: var(--color-text-muted);">Booking Information</h3>
        <div style="background: var(--color-bg-soft); padding: 1rem; border-radius: var(--radius-md);">
          <p style="margin: 0.5rem 0;"><strong>ID:</strong> #${booking._id?.slice(-6)}</p>
          <p style="margin: 0.5rem 0;"><strong>Status:</strong> <span style="text-transform: capitalize; color: ${booking.status === 'confirmed' ? 'var(--color-success)' : booking.status === 'cancelled' ? 'var(--color-danger)' : 'var(--color-text-muted)'};">${booking.status}</span></p>
          <p style="margin: 0.5rem 0;"><strong>Date:</strong> ${booking.dateString}</p>
          <p style="margin: 0.5rem 0;"><strong>Time Slot:</strong> ${booking.slot}</p>
          <p style="margin: 0.5rem 0;"><strong>Service Type:</strong> ${booking.serviceType === 'at-home' ? '📍 At-home' : '🏢 In-salon'}</p>
        </div>
      </div>
      
      <div>
        <h3 style="margin: 0 0 0.75rem; font-size: 1rem; color: var(--color-text-muted);">Customer Details</h3>
        <div style="background: var(--color-bg-soft); padding: 1rem; border-radius: var(--radius-md);">
          <p style="margin: 0.5rem 0;"><strong>Phone:</strong> ${booking.userId?.phone || 'N/A'}</p>
          <p style="margin: 0.5rem 0;"><strong>Name:</strong> ${booking.userId?.name || 'N/A'}</p>
        </div>
      </div>
      
      <div>
        <h3 style="margin: 0 0 0.75rem; font-size: 1rem; color: var(--color-text-muted);">Services & Payment</h3>
        <div style="background: var(--color-bg-soft); padding: 1rem; border-radius: var(--radius-md);">
          ${servicesList}
          <div style="display: flex; justify-content: space-between; padding: 1rem 0 0.5rem; margin-top: 0.5rem; border-top: 2px solid var(--color-border-strong); font-size: 1.1rem;">
            <strong>Total:</strong>
            <strong style="color: var(--color-accent);">${formatPrice(booking.total)}</strong>
          </div>
          <p style="margin: 0.5rem 0;"><strong>Payment Method:</strong> ${booking.paymentMethod === 'online' ? '💳 Online' : '🏢 Pay at Salon'}</p>
        </div>
      </div>
      
      ${booking.cancellationReason ? `
        <div>
          <h3 style="margin: 0 0 0.75rem; font-size: 1rem; color: var(--color-danger);">Cancellation Reason</h3>
          <div style="background: rgba(251, 113, 133, 0.1); padding: 1rem; border-radius: var(--radius-md); border: 1px solid var(--color-danger);">
            <p style="margin: 0;">${booking.cancellationReason}</p>
          </div>
        </div>
      ` : ''}
    </div>
  `;

  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
}

// Reschedule booking (simplified - shows prompt)
async function rescheduleBooking(bookingId) {
  const newDate = prompt('Enter new date (YYYY-MM-DD):');
  if (!newDate) return;

  const newSlot = prompt('Enter new slot number (1-8):');
  if (!newSlot) return;

  try {
    await adminApiCall(`/admin/bookings/${bookingId}/reschedule`, {
      method: 'PATCH',
      body: JSON.stringify({
        dateString: newDate,
        slot: parseInt(newSlot)
      })
    });

    console.log('✅ Booking rescheduled');
    loadAdminCustomersAndBookings();
  } catch (error) {
    alert(`Failed to reschedule: ${error.message}`);
  }
}

// SECTION: Admin Search & Filters

let currentFilters = {
  search: '',
  status: 'all',
  dateRange: 'all'
};

function getDateRange(range) {
  const today = new Date();
  today.setHours(0, 0, 0, 0);

  switch (range) {
    case 'today':
      return { dateFrom: today.toISOString().split('T')[0], dateTo: today.toISOString().split('T')[0] };
    case 'week':
      const weekStart = new Date(today);
      weekStart.setDate(today.getDate() - today.getDay());
      const weekEnd = new Date(weekStart);
      weekEnd.setDate(weekStart.getDate() + 6);
      return { dateFrom: weekStart.toISOString().split('T')[0], dateTo: weekEnd.toISOString().split('T')[0] };
    case 'month':
      const monthStart = new Date(today.getFullYear(), today.getMonth(), 1);
      const monthEnd = new Date(today.getFullYear(), today.getMonth() + 1, 0);
      return { dateFrom: monthStart.toISOString().split('T')[0], dateTo: monthEnd.toISOString().split('T')[0] };
    default:
      return {};
  }
}

async function applyFilters() {
  if (!adminLoggedIn || !adminToken) return;

  try {
    const params = new URLSearchParams();

    if (currentFilters.search) {
      params.append('search', currentFilters.search);
    }

    if (currentFilters.status !== 'all') {
      params.append('status', currentFilters.status);
    }

    const dateRange = getDateRange(currentFilters.dateRange);
    if (dateRange.dateFrom) {
      params.append('dateFrom', dateRange.dateFrom);
    }
    if (dateRange.dateTo) {
      params.append('dateTo', dateRange.dateTo);
    }

    const bookings = await adminApiCall(`/admin/bookings?${params.toString()}`);
    renderAdminBookings(bookings);
    updateAdminStats([], bookings);
  } catch (error) {
    console.error('Filter error:', error);
  }
}

// SECTION: Auto-Refresh

let autoRefreshInterval = null;
let autoRefreshEnabled = false;

function startAutoRefresh() {
  if (autoRefreshInterval) return;

  autoRefreshEnabled = true;
  console.log('🔄 Auto-refresh enabled (60s)');

  autoRefreshInterval = setInterval(() => {
    // Skip if modal is open
    if (document.querySelector('.modal.is-open')) {
      console.log('⏸️ Skipping auto-refresh (modal open)');
      return;
    }

    console.log('🔄 Auto-refreshing data...');
    loadAdminCustomersAndBookings(true); // Silent refresh
  }, 60000); // 60 seconds
}

function stopAutoRefresh() {
  if (autoRefreshInterval) {
    clearInterval(autoRefreshInterval);
    autoRefreshInterval = null;
    autoRefreshEnabled = false;
    console.log('⏹️ Auto-refresh disabled');
  }
}

// SECTION: Analytics

let currentAnalyticsPeriod = 'week';

async function loadAnalytics() {
  if (!adminLoggedIn || !adminToken) return;

  try {
    const data = await adminApiCall(`/admin/analytics?period=${currentAnalyticsPeriod}`);

    // Update stats
    const revenueEl = document.getElementById('analyticsRevenue');
    const completedEl = document.getElementById('analyticsCompleted');
    const cancellationRateEl = document.getElementById('analyticsCancellationRate');

    if (revenueEl) revenueEl.textContent = formatPrice(data.revenue.total);
    if (completedEl) completedEl.textContent = data.bookings.completed;
    if (cancellationRateEl) cancellationRateEl.textContent = `${data.bookings.cancellationRate}%`;

    // Render popular services
    renderPopularServices(data.popularServices);

    // Render peak hours
    renderPeakHours(data.peakHours);

  } catch (error) {
    console.error('Analytics error:', error);
  }
}

function renderPopularServices(services) {
  const container = document.getElementById('analyticsServices');
  if (!container) return;

  if (!services || services.length === 0) {
    container.innerHTML = '<p class="muted">No data available</p>';
    return;
  }

  const maxCount = Math.max(...services.map(s => s.count));

  const html = services.map((service, index) => `
    <div style="display: flex; flex-direction: column; gap: 0.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <span style="font-size: 0.9rem; font-weight: 600;">${index + 1}. ${service.name}</span>
        <span style="font-size: 0.85rem; color: var(--color-text-soft);">${service.count} bookings</span>
      </div>
      <div style="width: 100%; height: 8px; background: var(--color-bg-elevated); border-radius: 999px; overflow: hidden;">
        <div style="width: ${(service.count / maxCount) * 100}%; height: 100%; background: linear-gradient(90deg, var(--color-accent), var(--color-accent-strong)); border-radius: 999px;"></div>
      </div>
      <div style="font-size: 0.8rem; color: var(--color-accent);">${formatPrice(service.revenue)}</div>
    </div>
  `).join('');

  container.innerHTML = html;
}

function renderPeakHours(peakHours) {
  const container = document.getElementById('analyticsPeakHours');
  if (!container) return;

  if (!peakHours || peakHours.length === 0) {
    container.innerHTML = '<p class="muted">No data available</p>';
    return;
  }

  const maxCount = Math.max(...peakHours.map(h => h.count));

  const html = peakHours.map(hour => `
    <div style="display: flex; flex-direction: column; gap: 0.5rem;">
      <div style="display: flex; justify-content: space-between; align-items: center;">
        <span style="font-size: 0.9rem; font-weight: 600;">Slot ${hour.slot}</span>
        <span style="font-size: 0.85rem; color: var(--color-text-soft);">${hour.count} bookings</span>
      </div>
      <div style="width: 100%; height: 8px; background: var(--color-bg-elevated); border-radius: 999px; overflow: hidden;">
        <div style="width: ${(hour.count / maxCount) * 100}%; height: 100%; background: linear-gradient(90deg, var(--color-success), #22c55e); border-radius: 999px;"></div>
      </div>
    </div>
  `).join('');

  container.innerHTML = html;
}

// SECTION: Admin refresh and retry buttons
const adminRefreshBtn = document.getElementById('adminRefreshBtn');
const adminRetryBtn = document.getElementById('adminRetryBtn');

adminRefreshBtn?.addEventListener('click', () => {
  console.log('🔄 Refreshing admin data...');
  loadAdminCustomersAndBookings();
});

adminRetryBtn?.addEventListener('click', () => {
  console.log('🔄 Retrying admin data load...');
  loadAdminCustomersAndBookings();
});

// SECTION: Customer Notes

let currentCustomerId = null;

async function openCustomerNotes(customer) {
  currentCustomerId = customer.id;

  const modal = document.getElementById('customerNotesModal');
  const nameEl = document.getElementById('customerNotesName');
  const infoEl = document.getElementById('customerNotesInfo');

  if (!modal || !nameEl || !infoEl) return;

  // Set customer info
  nameEl.textContent = `${customer.phone} - ${customer.name || 'No name'}`;
  infoEl.innerHTML = `
    <p style="margin: 0.5rem 0;"><strong>Total Bookings:</strong> ${customer.totalBookings || 0}</p>
    <p style="margin: 0.5rem 0;"><strong>Member Since:</strong> ${new Date(customer.joinedAt).toLocaleDateString()}</p>
  `;

  // Fetch fresh customer data with notes
  try {
    const customerData = await adminApiCall(`/admin/customers/${customer.id}`);
    renderCustomerNotes(customerData.customer.notes || []);
  } catch (error) {
    console.error('Failed to load customer:', error);
    renderCustomerNotes([]);
  }

  modal.classList.add('is-open');
  modal.setAttribute('aria-hidden', 'false');
}

function renderCustomerNotes(notes) {
  const container = document.getElementById('customerNotesList');
  if (!container) return;

  if (!notes || notes.length === 0) {
    container.innerHTML = '<p class="muted">No notes yet</p>';
    return;
  }

  // Sort by date (newest first)
  const sortedNotes = [...notes].sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt));

  const html = sortedNotes.map(note => `
    <div class="note-item">
      <div class="note-text">${note.text}</div>
      <div class="note-meta">
        <span>${note.createdBy || 'Admin'}</span> • 
        <span>${new Date(note.createdAt).toLocaleString('en-IN', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit'
  })}</span>
      </div>
    </div>
  `).join('');

  container.innerHTML = html;
}

async function saveCustomerNote() {
  if (!currentCustomerId) return;

  const input = document.getElementById('customerNoteInput');
  const note = input?.value.trim();

  if (!note) {
    alert('Please enter a note');
    return;
  }

  try {
    const result = await adminApiCall(`/admin/customers/${currentCustomerId}/notes`, {
      method: 'POST',
      body: JSON.stringify({ note })
    });

    // Clear input
    input.value = '';

    // Re-render notes
    renderCustomerNotes(result.notes);

    console.log('✅ Note saved');
  } catch (error) {
    alert(`Failed to save note: ${error.message}`);
  }
}

// SECTION: Initialization
async function init() {
  console.log('🚀 Kingsman Cuts App Starting...');

  // Load auth from storage
  loadAuthFromStorage();

  // Initialize date picker
  initDatePicker();

  // Load data from backend
  await loadServices();
  await loadSlots();

  // Start auto-refresh
  startSlotRefresh();

  // Initial renders
  renderCart();
  updateAuthUI();

  // Set default view
  renderView('home');

  console.log('✅ App initialized successfully!');

  // Remove loader
  if (typeof window.finishAppLoader === 'function') {
    window.finishAppLoader();
  }
}

// SECTION: Auto-Refresh Event Listener

const autoRefreshToggle = document.getElementById('autoRefreshToggle');
const autoRefreshStatus = document.getElementById('autoRefreshStatus');

autoRefreshToggle?.addEventListener('change', (e) => {
  if (e.target.checked) {
    startAutoRefresh();
    if (autoRefreshStatus) {
      autoRefreshStatus.textContent = 'ON';
      autoRefreshStatus.style.color = 'var(--color-success)';
    }
  } else {
    stopAutoRefresh();
    if (autoRefreshStatus) {
      autoRefreshStatus.textContent = 'OFF';
      autoRefreshStatus.style.color = 'var(--color-text-soft)';
    }
  }
});

// SECTION: Analytics Period Event Listeners

document.querySelectorAll('.period-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const period = e.target.dataset.period;
    if (!period) return;

    // Update active state
    document.querySelectorAll('.period-btn').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');

    // Load analytics for new period
    currentAnalyticsPeriod = period;
    loadAnalytics();
  });
});

// SECTION: Export Reports Event Listeners

// Export Bookings to Excel
document.getElementById('exportBookingsBtn')?.addEventListener('click', async () => {
  const today = new Date().toISOString().split('T')[0];
  const lastMonth = new Date();
  lastMonth.setMonth(lastMonth.getMonth() - 1);
  const monthAgo = lastMonth.toISOString().split('T')[0];

  const dateFrom = prompt('Start date (YYYY-MM-DD):', monthAgo) || monthAgo;
  const dateTo = prompt('End date (YYYY-MM-DD):', today) || today;

  try {
    const token = adminToken || localStorage.getItem('adminToken');
    const response = await fetch(`/api/admin/export/bookings?dateFrom=${dateFrom}&dateTo=${dateTo}`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!response.ok) throw new Error('Export failed');

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `bookings-${dateFrom}-${dateTo}.xlsx`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    console.log(`📥 Exported bookings: ${dateFrom} to ${dateTo}`);
  } catch (error) {
    alert('Failed to export bookings. Please try again.');
    console.error('Export error:', error);
  }
});

// Export Analytics to PDF
document.getElementById('exportAnalyticsBtn')?.addEventListener('click', async () => {
  const period = currentAnalyticsPeriod || 'week';

  try {
    const token = adminToken || localStorage.getItem('adminToken');
    const response = await fetch(`/api/admin/export/analytics?period=${period}`, {
      headers: {
        'Authorization': `Bearer ${token}`
      }
    });

    if (!response.ok) throw new Error('Export failed');

    const blob = await response.blob();
    const url = window.URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analytics-${period}.pdf`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.URL.revokeObjectURL(url);

    console.log(`📄 Exported analytics: ${period}`);
  } catch (error) {
    alert('Failed to export analytics. Please try again.');
    console.error('Export error:', error);
  }
});


// Booking Toggle Button (Kill Switch) - Event Listener
document.getElementById('bookingToggleBtn')?.addEventListener('click', () => {
  if (adminLoggedIn && typeof toggleBookingAcceptance === 'function') {
    toggleBookingAcceptance();
  }
});

// SECTION: Admin Filter Event Listeners

// Search input
const bookingSearchInput = document.getElementById('bookingSearch');
bookingSearchInput?.addEventListener('input', (e) => {
  const searchTerm = e.target.value.trim().toLowerCase();
  currentFilters.search = searchTerm;

  // Filter Customers Local
  if (typeof adminCustomersData !== 'undefined' && adminCustomersData.length > 0) {
    const filteredCustomers = adminCustomersData.filter(c =>
      (c.phone && c.phone.toLowerCase().includes(searchTerm)) ||
      (c.name && c.name.toLowerCase().includes(searchTerm))
    );
    renderAdminCustomers(filteredCustomers);
  }

  applyFilters();
});

// Date filter
const dateFilterSelect = document.getElementById('dateFilter');
dateFilterSelect?.addEventListener('change', (e) => {
  currentFilters.dateRange = e.target.value;
  applyFilters();
});

// Status filter buttons
document.querySelectorAll('.filter-btn').forEach(btn => {
  btn.addEventListener('click', (e) => {
    const status = e.target.dataset.status;
    if (!status) return;

    // Update active state
    document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
    e.target.classList.add('active');

    // Apply filter
    currentFilters.status = status;
    applyFilters();
  });
});

// Clear filters
const clearFiltersBtn = document.getElementById('clearFilters');
clearFiltersBtn?.addEventListener('click', () => {
  currentFilters = { search: '', status: 'all', dateRange: 'all' };

  // Reset UI
  if (bookingSearchInput) bookingSearchInput.value = '';
  if (dateFilterSelect) dateFilterSelect.value = 'all';
  document.querySelectorAll('.filter-btn').forEach(b => b.classList.remove('active'));
  document.querySelector('.filter-btn[data-status="all"]')?.classList.add('active');

  // Reload all bookings
  loadAdminCustomersAndBookings();
});

// Booking action buttons (event delegation)
document.addEventListener('click', (e) => {
  const target = e.target;

  // Confirm booking
  if (target.classList.contains('btn-confirm')) {
    const bookingId = target.dataset.id;
    if (bookingId) confirmBooking(bookingId);
  }

  // Cancel booking
  if (target.classList.contains('btn-cancel')) {
    const bookingId = target.dataset.id;
    if (bookingId) openCancelModal(bookingId);
  }

  // View details
  if (target.classList.contains('btn-details')) {
    const bookingId = target.dataset.id;
    if (bookingId) showBookingDetails(bookingId);
  }

  // Reschedule
  if (target.classList.contains('btn-reschedule')) {
    const bookingId = target.dataset.id;
    if (bookingId) rescheduleBooking(bookingId);
  }
});

// Cancel modal confirm button
const confirmCancelBtn = document.getElementById('confirmCancelBtn');
confirmCancelBtn?.addEventListener('click', cancelBooking);

// Modal close handlers for new modals
document.querySelectorAll('#bookingDetailsModal [data-close-modal], #cancelModal [data-close-modal]').forEach(el => {
  el.addEventListener('click', () => {
    document.getElementById('bookingDetailsModal')?.classList.remove('is-open');
    document.getElementById('cancelModal')?.classList.remove('is-open');
  });
});

// Customer notes modal event listeners
const saveCustomerNoteBtn = document.getElementById('saveCustomerNoteBtn');
saveCustomerNoteBtn?.addEventListener('click', saveCustomerNote);

document.querySelectorAll('#customerNotesModal [data-close-modal]').forEach(el => {
  el.addEventListener('click', () => {
    const modal = document.getElementById('customerNotesModal');
    if (modal) {
      modal.classList.remove('is-open');
      modal.setAttribute('aria-hidden', 'true');
    }
    currentCustomerId = null;
  });
});

// SECTION: VIP Callback Form
const vipCallbackForm = document.getElementById('vipCallbackForm');
vipCallbackForm?.addEventListener('submit', async (e) => {
  e.preventDefault();

  const name = document.getElementById('vipName').value.trim();
  const phone = document.getElementById('vipPhone').value.trim();
  const email = document.getElementById('vipEmail').value.trim();
  const preferredTime = document.getElementById('vipPreferredTime').value;
  const message = document.getElementById('vipMessage').value.trim();
  const isHomeService = document.getElementById('vipHomeService')?.checked || false;

  // Validate phone number
  if (!/^\d{10}$/.test(phone)) {
    alert('Please enter a valid 10-digit phone number');
    return;
  }

  // Store callback request (in real app, this would go to backend)
  const callbackRequest = {
    name,
    phone,
    email: email || null,
    preferredTime,
    message: message || null,
    isHomeService,
    requestedAt: new Date().toISOString(),
    status: 'pending'
  };

  // Save to localStorage for demo purposes
  const existingRequests = JSON.parse(localStorage.getItem('vipCallbackRequests') || '[]');
  existingRequests.push(callbackRequest);
  localStorage.setItem('vipCallbackRequests', JSON.stringify(existingRequests));

  console.log('📞 VIP Callback Request:', callbackRequest);

  // Hide form and show success message
  vipCallbackForm.style.display = 'none';
  document.getElementById('vipCallbackSuccess').style.display = 'block';

  // Reset form
  vipCallbackForm.reset();

  // Optional: Reset after 5 seconds
  setTimeout(() => {
    vipCallbackForm.style.display = 'block';
    document.getElementById('vipCallbackSuccess').style.display = 'none';
  }, 5000);
});

// SECTION: App Loader Logic
function startAppLoader() {
  const loaderBar = document.getElementById('loaderBar');
  if (!loaderBar) return;

  // Simulate loading progress
  let progress = 0;
  const interval = setInterval(() => {
    progress += Math.random() * 10;
    if (progress > 90) {
      clearInterval(interval);
      progress = 90; // Hold at 90% until app is ready
    }
    loaderBar.style.width = `${progress}%`;
  }, 200);

  // Expose finish function to global scope
  window.finishAppLoader = () => {
    clearInterval(interval);
    loaderBar.style.width = '100%';

    setTimeout(() => {
      const loader = document.getElementById('appLoader');
      if (loader) {
        loader.classList.add('is-hidden');
        setTimeout(() => {
          loader.remove(); // Remove from DOM
        }, 500);
      }
    }, 500); // Wait for bar to fill
  };
}

// Start loader immediately
startAppLoader();

// Start the app when DOM is ready
document.addEventListener('DOMContentLoaded', init);

// Also handle if script loads after DOM is ready
if (document.readyState === 'complete' || document.readyState === 'interactive') {
  init(); // init will call window.finishAppLoader() when done
}






