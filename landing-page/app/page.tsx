import { useState } from 'react'
import Navbar from './components/Navbar'
import HeroSection from './components/HeroSection'
import PainPointSection from './components/PainPointSection'
import SolutionSection from './components/SolutionSection'
import HowItWorksSection from './components/HowItWorksSection'
import FeaturesSection from './components/FeaturesSection'
import SocialProofSection from './components/SocialProofSection'
import PricingSection from './components/PricingSection'
import FAQSection from './components/FAQSection'
import FinalCTASection from './components/FinalCTASection'
import FooterSection from './components/FooterSection'
import TrialSignupModal from './components/TrialSignupModal'

export default function Home() {
  const [trialModalOpen, setTrialModalOpen] = useState(false)

  const openTrialModal = () => setTrialModalOpen(true)
  const closeTrialModal = () => setTrialModalOpen(false)

  return (
    <div className="dark">
      <Navbar />
      <main>
        <HeroSection />
        <PainPointSection />
        <SolutionSection />
        <HowItWorksSection />
        <FeaturesSection />
        <SocialProofSection />
        <PricingSection onTrialClick={openTrialModal} />
        <FAQSection />
        <FinalCTASection onTrialClick={openTrialModal} />
      </main>
      <FooterSection />
      <TrialSignupModal isOpen={trialModalOpen} onClose={closeTrialModal} />
    </div>
  )
}
