import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Sparkles, Target, Briefcase, GraduationCap, Building2,
  ArrowRight, Zap, CheckCircle2,
} from "lucide-react";
import { useAuth } from "@/hooks/useAuth";
import { Logo } from "@/components/Logo";

const Landing = () => {
  const { user, role } = useAuth();
  const dashHref =
    role === "admin" ? "/admin/dashboard" :
    role === "company" ? "/company" :
    "/student";

  return (
    <div className="min-h-screen overflow-hidden">
      {/* NAV */}
      <header className="absolute top-0 inset-x-0 z-20">
        <div className="container flex items-center justify-between py-5">
          <Link to="/">
            <Logo size={36} />
          </Link>
          <div className="flex items-center gap-2">
            {user ? (
              <Button asChild><Link to={dashHref}>Open dashboard</Link></Button>
            ) : (
              <>
                <Button asChild variant="ghost"><Link to="/auth">Sign in</Link></Button>
                <Button asChild className="gradient-primary text-primary-foreground border-0 shadow-soft hover:shadow-glow transition-smooth">
                  <Link to="/auth?mode=signup">Get started</Link>
                </Button>
              </>
            )}
          </div>
        </div>
      </header>

      {/* HERO */}
      <section className="relative pt-32 pb-24">
        {/* Background blobs */}
        <div aria-hidden className="absolute -top-16 -left-16 h-48 w-48 md:h-96 md:w-96 md:-top-32 md:-left-32 rounded-full bg-primary/30 blur-3xl animate-blob" />
        <div aria-hidden className="absolute top-16 -right-10 h-48 w-48 md:h-96 md:w-96 md:top-32 md:-right-20 rounded-full bg-accent/40 blur-3xl animate-blob" style={{ animationDelay: "5s" }}/>

        <div className="container relative flex flex-col items-center text-center max-w-3xl mx-auto">
          <div className="space-y-7 animate-fade-up">
            <div className="inline-flex items-center gap-2 px-4 py-1.5 rounded-full bg-card border border-border shadow-sm text-sm font-medium">
              <Zap className="h-4 w-4 text-accent-foreground fill-accent" />
              Skill-based job matching for the next gen
            </div>
            <h1 className="font-display text-4xl sm:text-5xl md:text-6xl lg:text-7xl font-bold leading-[1.05]">
              Land the job that <span className="text-gradient">actually fits</span> you.
            </h1>
            <p className="text-lg text-muted-foreground max-w-xl mx-auto">
              SkillSync matches students to roles based on real skills, not buzzwords.
              See your match % on every job — and apply with one click.
            </p>
            <div className="flex flex-col sm:flex-row gap-3 justify-center">
              <Button asChild size="lg" className="gradient-primary text-primary-foreground border-0 h-12 px-7 text-base shadow-soft hover:shadow-glow transition-smooth">
                <Link to="/auth?mode=signup&role=student">
                  <GraduationCap className="mr-1" /> I'm a student
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline" className="h-12 px-7 text-base border-2 hover:bg-accent hover:text-accent-foreground hover:border-accent transition-smooth">
                <Link to="/auth?mode=signup&role=company">
                  <Building2 className="mr-1" /> I'm hiring
                </Link>
              </Button>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 pt-4 text-sm text-muted-foreground">
              {["Free for students", "Smart skill matching", "Track every application"].map((t) => (
                <span key={t} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4 text-success" /> {t}
                </span>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section className="container py-20">
        <div className="text-center max-w-2xl mx-auto mb-14">
          <h2 className="font-display text-4xl md:text-5xl font-bold mb-3">How it works</h2>
          <p className="text-muted-foreground">Three steps. Zero fluff.</p>
        </div>
        <div className="grid md:grid-cols-3 gap-6">
          {[
            { icon: Target, title: "Tell us your skills", desc: "Build a quick profile with your skills, education, and what you want to do." },
            { icon: Briefcase, title: "See your match %", desc: "Every job shows how well it fits, scored on skills, role, experience and location." },
            { icon: Sparkles, title: "Apply & track", desc: "One-click apply. Watch your status move from Applied to Interview to Accepted." },
          ].map(({ icon: Icon, title, desc }, i) => (
            <Card key={title} className="p-7 border-2 hover:border-primary/40 transition-smooth hover:shadow-soft group">
              <div className="h-12 w-12 rounded-xl gradient-primary flex items-center justify-center mb-5 group-hover:scale-110 transition-bounce shadow-soft">
                <Icon className="h-6 w-6 text-primary-foreground"/>
              </div>
              <div className="text-xs font-display font-bold text-muted-foreground mb-1">STEP {i+1}</div>
              <h3 className="font-display font-bold text-xl mb-2">{title}</h3>
              <p className="text-sm text-muted-foreground">{desc}</p>
            </Card>
          ))}
        </div>
      </section>

      {/* TWO PATHS */}
      <section className="container py-20">
        <div className="grid md:grid-cols-2 gap-6">
          <Card className="p-8 lg:p-10 border-0 gradient-primary text-primary-foreground overflow-hidden relative">
            <div className="absolute -top-10 -right-10 h-40 w-40 rounded-full bg-white/10 blur-2xl"/>
            <GraduationCap className="h-10 w-10 mb-5"/>
            <h3 className="font-display text-3xl font-bold mb-3">For students</h3>
            <p className="opacity-90 mb-6">Browse curated jobs ranked by your real fit. Track applications. Stand out with your skills, not your CV format.</p>
            <Button asChild variant="secondary" className="bg-white text-primary hover:bg-white/90">
              <Link to="/auth?mode=signup&role=student">Create student account <ArrowRight className="ml-1 h-4 w-4"/></Link>
            </Button>
          </Card>
          <Card className="p-8 lg:p-10 border-2 border-accent bg-card relative overflow-hidden">
            <div className="absolute -bottom-12 -left-12 h-40 w-40 rounded-full bg-accent/30 blur-2xl"/>
            <Building2 className="h-10 w-10 mb-5 text-primary"/>
            <h3 className="font-display text-3xl font-bold mb-3">For companies</h3>
            <p className="text-muted-foreground mb-6">Post a role. Get applicants ranked by match score. Move them through your pipeline in clicks.</p>
            <Button asChild className="gradient-accent text-accent-foreground border-0 hover:opacity-90">
              <Link to="/auth?mode=signup&role=company">Hire on SkillSync <ArrowRight className="ml-1 h-4 w-4"/></Link>
            </Button>
          </Card>
        </div>
      </section>

      {/* FOOTER */}
      <footer className="bg-muted/30 border-t border-border mt-20">
        <div className="container py-12">
          <div className="grid md:grid-cols-4 gap-4 sm:gap-8 mb-8">
            {/* Brand */}
            <div className="space-y-4">
              <Link to="/" className="inline-flex items-center gap-2">
                <Logo size={32} />
              </Link>
              <p className="text-sm text-muted-foreground">
                The smarter way to match talent with opportunity.
              </p>
            </div>

            {/* Product */}
            <div>
              <h4 className="font-display font-semibold mb-4">Product</h4>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li><Link to="/auth?mode=signup&role=student" className="hover:text-foreground transition-colors">For Students</Link></li>
                <li><Link to="/auth?mode=signup&role=company" className="hover:text-foreground transition-colors">For Companies</Link></li>
                <li><Link to="/auth" className="hover:text-foreground transition-colors">Pricing</Link></li>
              </ul>
            </div>

            {/* Company */}
            <div>
              <h4 className="font-display font-semibold mb-4">Company</h4>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li><Link to="#" className="hover:text-foreground transition-colors">About</Link></li>
                <li><Link to="#" className="hover:text-foreground transition-colors">Blog</Link></li>
                <li><Link to="#" className="hover:text-foreground transition-colors">Careers</Link></li>
              </ul>
            </div>

            {/* Legal */}
            <div>
              <h4 className="font-display font-semibold mb-4">Legal</h4>
              <ul className="space-y-2 text-sm text-muted-foreground">
                <li><Link to="#" className="hover:text-foreground transition-colors">Privacy Policy</Link></li>
                <li><Link to="#" className="hover:text-foreground transition-colors">Terms of Service</Link></li>
                <li><Link to="#" className="hover:text-foreground transition-colors">Contact</Link></li>
              </ul>
            </div>
          </div>

          <div className="border-t border-border pt-8 flex flex-col md:flex-row justify-between items-center gap-4">
            <p className="text-sm text-muted-foreground">
              © 2026 SkillSync. All rights reserved.
            </p>
            <div className="flex items-center gap-6 text-sm text-muted-foreground">
              <Link to="#" className="hover:text-foreground transition-colors">Twitter</Link>
              <Link to="#" className="hover:text-foreground transition-colors">LinkedIn</Link>
              <Link to="#" className="hover:text-foreground transition-colors">GitHub</Link>
            </div>
          </div>
        </div>
      </footer>
    </div>
  );
};

export default Landing;
